//! Binary ARSC (Android Resource Storage Container) parser.
//!
//! Parses the resources.arsc file found in APK files to build a lookup table
//! for resolving resource references (e.g., `@string/app_name` → "My App").
//!
//! Focuses on string resources in the default configuration, which covers
//! the most common use case: resolving `android:label="@string/app_name"`.

use std::collections::HashMap;

// Chunk types
const CHUNK_TABLE: u16 = 0x0002;
const CHUNK_STRING_POOL: u16 = 0x0001;
const CHUNK_PACKAGE: u16 = 0x0200;
const CHUNK_TYPE: u16 = 0x0201;

// Value types
const TYPE_STRING: u8 = 0x03;
const TYPE_REFERENCE: u8 = 0x01;

// Flags for ResTable_entry
const FLAG_COMPLEX: u16 = 0x0001;

/// A string pool containing strings referenced by the resource table.
pub struct StringPool {
    pub strings: Vec<String>,
}

impl StringPool {
    pub fn parse(data: &[u8], offset: usize) -> Result<(Self, usize), String> {
        if offset + 28 > data.len() {
            return Err("String pool header too short".into());
        }

        let chunk_type = u16::from_le_bytes([data[offset], data[offset + 1]]);
        if chunk_type != CHUNK_STRING_POOL {
            return Err(format!("Expected string pool chunk, got {chunk_type:#x}"));
        }

        let chunk_size = u32::from_le_bytes([
            data[offset + 4],
            data[offset + 5],
            data[offset + 6],
            data[offset + 7],
        ]) as usize;
        let string_count = u32::from_le_bytes([
            data[offset + 8],
            data[offset + 9],
            data[offset + 10],
            data[offset + 11],
        ]) as usize;
        let flags = u32::from_le_bytes([
            data[offset + 16],
            data[offset + 17],
            data[offset + 18],
            data[offset + 19],
        ]);
        let strings_start = u32::from_le_bytes([
            data[offset + 20],
            data[offset + 21],
            data[offset + 22],
            data[offset + 23],
        ]) as usize;

        let is_utf8 = (flags & 0x00000100) != 0;

        let offsets_start = offset + 28;
        let mut offsets = Vec::with_capacity(string_count);
        for i in 0..string_count {
            let pos = offsets_start + i * 4;
            if pos + 4 > data.len() {
                return Err("String offset out of bounds".into());
            }
            offsets.push(u32::from_le_bytes([
                data[pos],
                data[pos + 1],
                data[pos + 2],
                data[pos + 3],
            ]) as usize);
        }

        let strings_base = offset + strings_start;
        let mut strings = Vec::with_capacity(string_count);
        for str_offset in &offsets {
            let pos = strings_base + str_offset;
            if pos >= data.len() {
                strings.push(String::new());
                continue;
            }

            if is_utf8 {
                let (_utf16_len, len_bytes) = read_length8(data, pos)?;
                let (utf8_len, len_bytes2) = read_length8(data, pos + len_bytes)?;
                let start = pos + len_bytes + len_bytes2;
                if start + utf8_len > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let s = String::from_utf8_lossy(&data[start..start + utf8_len]).to_string();
                strings.push(s);
            } else {
                if pos + 2 > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let first = u16::from_le_bytes([data[pos], data[pos + 1]]) as usize;
                let (len, len_bytes) = if first & 0x8000 != 0 {
                    if pos + 4 > data.len() {
                        strings.push(String::new());
                        continue;
                    }
                    let second = u16::from_le_bytes([data[pos + 2], data[pos + 3]]) as usize;
                    ((((first & 0x7fff) << 16) | second), 4)
                } else {
                    (first, 2)
                };
                let start = pos + len_bytes;
                let byte_len = len * 2;
                if start + byte_len > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let utf16: Vec<u16> = data[start..start + byte_len]
                    .chunks(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .collect();
                strings.push(String::from_utf16_lossy(&utf16));
            }
        }

        Ok((Self { strings }, offset + chunk_size))
    }

    pub fn get(&self, index: usize) -> &str {
        self.strings.get(index).map(|s| s.as_str()).unwrap_or("")
    }
}

/// Read a variable-length value (1 or 2 bytes) from UTF-8 string pool.
fn read_length8(data: &[u8], offset: usize) -> Result<(usize, usize), String> {
    if offset >= data.len() {
        return Err("Length read out of bounds".into());
    }
    let first = data[offset];
    if first & 0x80 != 0 {
        if offset + 2 > data.len() {
            return Err("Length read out of bounds".into());
        }
        let value = (((first & 0x7f) as usize) << 8) | (data[offset + 1] as usize);
        Ok((value, 2))
    } else {
        Ok((first as usize, 1))
    }
}

/// A resolved resource table mapping resource IDs to string values.
#[derive(Debug, Default)]
pub struct ResourceTable {
    /// Maps resource ID (e.g., 0x7f0b0021) to string value.
    pub strings: HashMap<u32, String>,
}

impl ResourceTable {
    /// Resolve a resource reference to its string value.
    /// Returns None if the resource ID is not found or not a string.
    pub fn resolve_string(&self, resource_id: u32) -> Option<&str> {
        self.strings.get(&resource_id).map(|s| s.as_str())
    }
}

/// Parse the binary resources.arsc and extract string resources.
pub fn parse_resources(data: &[u8]) -> Result<ResourceTable, String> {
    if data.len() < 12 {
        return Err("File too short for ARSC".into());
    }

    let chunk_type = u16::from_le_bytes([data[0], data[1]]);
    if chunk_type != CHUNK_TABLE {
        return Err(format!("Invalid ARSC magic: {chunk_type:#x}"));
    }

    let mut table = ResourceTable::default();
    let package_count = u32::from_le_bytes([data[8], data[9], data[10], data[11]]) as usize;

    // After the table header (12 bytes), there's a global string pool
    let mut offset = 12;

    // Parse global string pool
    let (global_pool, next_offset) = StringPool::parse(data, offset)?;
    offset = next_offset;

    // Iterate through packages
    for _ in 0..package_count {
        if offset + 8 > data.len() {
            break;
        }

        let chunk_type = u16::from_le_bytes([data[offset], data[offset + 1]]);
        if chunk_type != CHUNK_PACKAGE {
            break;
        }

        let chunk_size = u32::from_le_bytes([
            data[offset + 4],
            data[offset + 5],
            data[offset + 6],
            data[offset + 7],
        ]) as usize;

        if chunk_size < 8 || offset + chunk_size > data.len() {
            break;
        }

        parse_package(data, offset, chunk_size, &global_pool, &mut table)?;
        offset += chunk_size;
    }

    Ok(table)
}

/// Parse a package chunk and extract string resources.
fn parse_package(
    data: &[u8],
    offset: usize,
    chunk_size: usize,
    global_pool: &StringPool,
    table: &mut ResourceTable,
) -> Result<(), String> {
    // ResTable_package layout (after 8-byte chunk header):
    // - id: u32 (offset + 8)
    // - name: [u16; 128] (offset + 12, 256 bytes)
    // - typeStrings: u32 (offset + 268)
    // - lastPublicType: u32 (offset + 272)
    // - keyStrings: u32 (offset + 276)
    // - lastPublicKey: u32 (offset + 280)
    // - typeIdOffset: u32 (offset + 284)

    if offset + 288 > data.len() {
        return Ok(());
    }

    let package_id = u32::from_le_bytes([
        data[offset + 8],
        data[offset + 9],
        data[offset + 10],
        data[offset + 11],
    ]);

    let type_strings_offset = u32::from_le_bytes([
        data[offset + 268],
        data[offset + 269],
        data[offset + 270],
        data[offset + 271],
    ]) as usize;

    let key_strings_offset = u32::from_le_bytes([
        data[offset + 276],
        data[offset + 277],
        data[offset + 278],
        data[offset + 279],
    ]) as usize;

    // Parse type string pool (contains "attr", "string", "layout", etc.)
    let (type_pool, _) = StringPool::parse(data, offset + type_strings_offset)?;

    // Parse key string pool (contains "app_name", "ic_launcher", etc.)
    let (key_pool, _) = StringPool::parse(data, offset + key_strings_offset)?;

    // Iterate through chunks within the package
    let package_end = offset + chunk_size;
    let mut chunk_offset = offset + 288;

    while chunk_offset + 8 <= package_end && chunk_offset + 8 <= data.len() {
        let inner_type = u16::from_le_bytes([data[chunk_offset], data[chunk_offset + 1]]);
        let inner_size = u32::from_le_bytes([
            data[chunk_offset + 4],
            data[chunk_offset + 5],
            data[chunk_offset + 6],
            data[chunk_offset + 7],
        ]) as usize;

        if inner_size < 8 || chunk_offset + inner_size > data.len() {
            break;
        }

        if inner_type == CHUNK_TYPE {
            parse_type_chunk(
                data,
                chunk_offset,
                inner_size,
                package_id,
                &type_pool,
                &key_pool,
                global_pool,
                table,
            )?;
        }

        chunk_offset += inner_size;
    }

    Ok(())
}

/// Parse a type chunk (ResTable_type) and extract string resource values.
#[allow(clippy::too_many_arguments)]
fn parse_type_chunk(
    data: &[u8],
    offset: usize,
    chunk_size: usize,
    package_id: u32,
    type_pool: &StringPool,
    _key_pool: &StringPool,
    global_pool: &StringPool,
    table: &mut ResourceTable,
) -> Result<(), String> {
    // ResTable_type layout (after 8-byte chunk header):
    // - id: u8 (offset + 8)
    // - res0: u8 (offset + 9)
    // - res1: u16 (offset + 10)
    // - entryCount: u32 (offset + 12)
    // - entriesStart: u32 (offset + 16)
    // - config: ResTable_config (offset + 20, variable size)

    if offset + 20 > data.len() {
        return Ok(());
    }

    let type_id = data[offset + 8] as u32;
    let entry_count = u32::from_le_bytes([
        data[offset + 12],
        data[offset + 13],
        data[offset + 14],
        data[offset + 15],
    ]) as usize;
    let entries_start = u32::from_le_bytes([
        data[offset + 16],
        data[offset + 17],
        data[offset + 18],
        data[offset + 19],
    ]) as usize;

    // Get the type name (e.g., "string", "layout")
    let type_name = type_pool.get((type_id - 1) as usize);

    // Only process string resources for now
    if type_name != "string" {
        return Ok(());
    }

    // Read config size to find where offsets array starts
    if offset + 20 > data.len() {
        return Ok(());
    }
    let config_size = u32::from_le_bytes([
        data[offset + 20],
        data[offset + 21],
        data[offset + 22],
        data[offset + 23],
    ]) as usize;

    // Offsets array starts after the config
    let offsets_start = offset + 20 + config_size;

    // Read entry offsets
    for entry_idx in 0..entry_count {
        let offset_pos = offsets_start + entry_idx * 4;
        if offset_pos + 4 > data.len() {
            break;
        }

        let entry_offset = u32::from_le_bytes([
            data[offset_pos],
            data[offset_pos + 1],
            data[offset_pos + 2],
            data[offset_pos + 3],
        ]) as usize;

        // No entry for this index (0xFFFFFFFF)
        if entry_offset == 0xFFFFFFFF {
            continue;
        }

        let entry_pos = offset + entries_start + entry_offset;
        if entry_pos + 8 > data.len() {
            continue;
        }

        // ResTable_entry:
        // - size: u16 (entry_pos + 0)
        // - flags: u16 (entry_pos + 2)
        // - key: u32 (entry_pos + 4)
        let entry_size = u16::from_le_bytes([data[entry_pos], data[entry_pos + 1]]) as usize;
        let flags = u16::from_le_bytes([data[entry_pos + 2], data[entry_pos + 3]]);

        // Skip complex/bag entries
        if flags & FLAG_COMPLEX != 0 {
            continue;
        }

        // Res_value follows the entry:
        // - size: u16 (entry_pos + entry_size + 0)
        // - res0: u8 (entry_pos + entry_size + 2)
        // - dataType: u8 (entry_pos + entry_size + 3)
        // - data: u32 (entry_pos + entry_size + 4)
        let value_pos = entry_pos + entry_size;
        if value_pos + 8 > data.len() {
            continue;
        }

        let data_type = data[value_pos + 3];
        let value_data = u32::from_le_bytes([
            data[value_pos + 4],
            data[value_pos + 5],
            data[value_pos + 6],
            data[value_pos + 7],
        ]);

        let resource_id = (package_id << 24) | (type_id << 16) | (entry_idx as u32);

        match data_type {
            TYPE_STRING => {
                let s = global_pool.get(value_data as usize);
                if !s.is_empty() {
                    table.strings.insert(resource_id, s.to_string());
                }
            }
            TYPE_REFERENCE => {
                // Reference to another resource — resolve recursively (one level)
                if let Some(resolved) = table.resolve_string(value_data) {
                    table.strings.insert(resource_id, resolved.to_string());
                }
            }
            _ => {}
        }
    }

    let _ = chunk_size;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_invalid_magic() {
        let data = [
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        ];
        let result = parse_resources(&data);
        assert!(result.is_err());
    }

    #[test]
    fn test_too_short() {
        let data = [0x02, 0x00];
        let result = parse_resources(&data);
        assert!(result.is_err());
    }

    #[test]
    fn test_resource_table_default() {
        let table = ResourceTable::default();
        assert!(table.resolve_string(0x7f0b0021).is_none());
    }

    #[test]
    fn test_resource_table_resolve() {
        let mut table = ResourceTable::default();
        table.strings.insert(0x7f0b0021, "My App".to_string());
        assert_eq!(table.resolve_string(0x7f0b0021), Some("My App"));
        assert_eq!(table.resolve_string(0x7f0b0022), None);
    }
}
