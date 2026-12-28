//! Minimal binary AXML (Android XML) parser for extracting manifest metadata.
//!
//! Parses the binary AndroidManifest.xml format found in APK files to extract:
//! - Package name, versionCode, versionName
//! - minSdkVersion, targetSdkVersion
//! - Requested permissions
//! - Application label

use std::io::Read;

// Chunk types
const CHUNK_STRING_POOL: u16 = 0x0001;
const CHUNK_RESOURCE_MAP: u16 = 0x0180;
const CHUNK_START_ELEMENT: u16 = 0x0102;

// Attribute value types
const TYPE_REFERENCE: u8 = 0x01;
const TYPE_STRING: u8 = 0x03;
const TYPE_INT_DEC: u8 = 0x10;
const TYPE_INT_HEX: u8 = 0x11;
const TYPE_INT_BOOLEAN: u8 = 0x12;

// Android resource IDs for common attributes
const ATTR_NAME: u32 = 0x01010003;
const ATTR_VERSION_CODE: u32 = 0x0101021b;
const ATTR_VERSION_NAME: u32 = 0x0101021c;
const ATTR_MIN_SDK_VERSION: u32 = 0x0101020c;
const ATTR_TARGET_SDK_VERSION: u32 = 0x01010270;
const ATTR_LABEL: u32 = 0x01010001;

/// Parsed manifest data.
#[derive(Debug, Clone, Default)]
pub struct ManifestData {
    pub package_name: String,
    pub version_code: i64,
    pub version_name: String,
    pub min_sdk: i32,
    pub target_sdk: i32,
    pub label: String,
    pub permissions: Vec<String>,
}

/// A string pool containing all strings referenced by the document.
struct StringPool {
    strings: Vec<String>,
}

impl StringPool {
    fn parse(data: &[u8], offset: usize) -> Result<(Self, usize), String> {
        if offset + 28 > data.len() {
            return Err("String pool header too short".into());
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

        // Read string offsets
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

        // Read strings
        let strings_base = offset + strings_start;
        let mut strings = Vec::with_capacity(string_count);
        for str_offset in &offsets {
            let pos = strings_base + str_offset;
            if pos >= data.len() {
                strings.push(String::new());
                continue;
            }

            if is_utf8 {
                // UTF-8: 1-2 bytes for UTF-16 length, 1-2 bytes for UTF-8 length, then data
                let (utf16_len, len_bytes) = read_length8(data, pos)?;
                let _ = utf16_len;
                let (utf8_len, len_bytes2) = read_length8(data, pos + len_bytes)?;
                let start = pos + len_bytes + len_bytes2;
                if start + utf8_len > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let s = String::from_utf8_lossy(&data[start..start + utf8_len]).to_string();
                strings.push(s);
            } else {
                // UTF-16: 2 bytes for length, then UTF-16LE data
                if pos + 2 > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let len = u16::from_le_bytes([data[pos], data[pos + 1]]) as usize;
                let start = pos + 2;
                let byte_len = len * 2;
                if start + byte_len > data.len() {
                    strings.push(String::new());
                    continue;
                }
                let utf16: Vec<u16> = data[start..start + byte_len]
                    .chunks_exact(2)
                    .map(|c| u16::from_le_bytes([c[0], c[1]]))
                    .collect();
                strings.push(String::from_utf16_lossy(&utf16));
            }
        }

        Ok((Self { strings }, offset + chunk_size))
    }

    fn get(&self, index: usize) -> &str {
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

/// Attribute stored in a start element chunk.
struct Attribute {
    name_index: usize,
    value_type: u8,
    value_data: u32,
    raw_value_index: usize,
}

/// Parse the binary AXML manifest and extract metadata.
pub fn parse_manifest<R: Read>(mut reader: R) -> Result<ManifestData, String> {
    let mut data = Vec::new();
    reader
        .read_to_end(&mut data)
        .map_err(|e| format!("Failed to read manifest: {e}"))?;

    if data.len() < 8 {
        return Err("File too short for AXML".into());
    }

    // Check magic: 0x00080003 (little-endian: 03 00 08 00)
    let magic = u32::from_le_bytes([data[0], data[1], data[2], data[3]]);
    if magic != 0x00080003 {
        return Err(format!("Invalid AXML magic: {magic:#x}"));
    }

    let mut result = ManifestData::default();
    let mut string_pool: Option<StringPool> = None;
    let mut resource_map: Vec<u32> = Vec::new();
    let mut offset = 8; // Skip file header

    while offset + 8 <= data.len() {
        let chunk_type = u16::from_le_bytes([data[offset], data[offset + 1]]);
        let chunk_size = u32::from_le_bytes([
            data[offset + 4],
            data[offset + 5],
            data[offset + 6],
            data[offset + 7],
        ]) as usize;

        if chunk_size < 8 || offset + chunk_size > data.len() {
            break;
        }

        match chunk_type {
            CHUNK_STRING_POOL => {
                let (pool, next) = StringPool::parse(&data, offset)?;
                string_pool = Some(pool);
                offset = next;
                continue;
            }
            CHUNK_RESOURCE_MAP => {
                // Resource map: list of resource IDs
                let count = (chunk_size - 8) / 4;
                for i in 0..count {
                    let pos = offset + 8 + i * 4;
                    if pos + 4 <= data.len() {
                        resource_map.push(u32::from_le_bytes([
                            data[pos],
                            data[pos + 1],
                            data[pos + 2],
                            data[pos + 3],
                        ]));
                    }
                }
            }
            CHUNK_START_ELEMENT => {
                if let Some(ref pool) = string_pool {
                    parse_start_element(
                        &data,
                        offset,
                        chunk_size,
                        pool,
                        &resource_map,
                        &mut result,
                    )?;
                }
            }
            _ => {}
        }

        offset += chunk_size;
    }

    Ok(result)
}

/// Parse a start element chunk and extract relevant attributes.
fn parse_start_element(
    data: &[u8],
    offset: usize,
    _chunk_size: usize,
    pool: &StringPool,
    resource_map: &[u32],
    result: &mut ManifestData,
) -> Result<(), String> {
    // Start element chunk layout (after 8-byte chunk header):
    // - lineNumber: u32 (offset + 8)
    // - comment: u32 (offset + 12)
    // - namespace: u32 (offset + 16)
    // - name: u32 (offset + 20)
    // - attributeStart: u16 (offset + 24)
    // - attributeSize: u16 (offset + 26)
    // - attributeCount: u16 (offset + 28)
    // - idIndex: u16 (offset + 30)
    // - classIndex: u16 (offset + 32)
    // - styleIndex: u16 (offset + 34)
    // Then attributes start at offset + 16 + attributeStart

    if offset + 36 > data.len() {
        return Ok(());
    }

    let name_index = u32::from_le_bytes([
        data[offset + 20],
        data[offset + 21],
        data[offset + 22],
        data[offset + 23],
    ]) as usize;
    let attr_start = u16::from_le_bytes([data[offset + 24], data[offset + 25]]) as usize;
    let attr_size = u16::from_le_bytes([data[offset + 26], data[offset + 27]]) as usize;
    let attr_count = u16::from_le_bytes([data[offset + 28], data[offset + 29]]) as usize;

    let element_name = pool.get(name_index);

    // Attributes start at offset + 16 + attr_start (16 = size of node header after chunk header)
    let attrs_offset = offset + 16 + attr_start;

    let mut attributes = Vec::with_capacity(attr_count);
    for i in 0..attr_count {
        let pos = attrs_offset + i * attr_size;
        if pos + 20 > data.len() {
            break;
        }

        // Attribute layout (20 bytes):
        // - namespace: u32 (pos + 0)
        // - name: u32 (pos + 4)
        // - rawValue: u32 (pos + 8)
        // - typedValue size: u16 (pos + 12)
        // - typedValue res0: u8 (pos + 14)
        // - typedValue dataType: u8 (pos + 15)
        // - typedValue data: u32 (pos + 16)

        let attr_name_index =
            u32::from_le_bytes([data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]])
                as usize;
        let raw_value_index =
            u32::from_le_bytes([data[pos + 8], data[pos + 9], data[pos + 10], data[pos + 11]])
                as usize;
        let value_type = data[pos + 15];
        let value_data = u32::from_le_bytes([
            data[pos + 16],
            data[pos + 17],
            data[pos + 18],
            data[pos + 19],
        ]);

        attributes.push(Attribute {
            name_index: attr_name_index,
            value_type,
            value_data,
            raw_value_index,
        });
    }

    // Get the resource ID for an attribute name
    let get_attr_resource_id = |name_index: usize| -> Option<u32> {
        // The resource map maps string pool indices to resource IDs
        // Attribute name indices in the resource map are offset by the
        // number of strings in the pool
        resource_map.get(name_index).copied()
    };

    // Get attribute value as string
    let get_string_value = |attr: &Attribute| -> String {
        if attr.raw_value_index != 0xFFFFFFFF {
            return pool.get(attr.raw_value_index).to_string();
        }
        match attr.value_type {
            TYPE_STRING => pool.get(attr.value_data as usize).to_string(),
            TYPE_INT_DEC => format!("{}", attr.value_data),
            TYPE_INT_HEX => format!("{:#x}", attr.value_data),
            TYPE_INT_BOOLEAN => {
                if attr.value_data != 0 {
                    "true".to_string()
                } else {
                    "false".to_string()
                }
            }
            TYPE_REFERENCE => format!("@${:08x}", attr.value_data),
            _ => String::new(),
        }
    };

    // Get attribute value as integer
    let get_int_value = |attr: &Attribute| -> Option<i64> {
        match attr.value_type {
            TYPE_INT_DEC | TYPE_INT_HEX | TYPE_INT_BOOLEAN => Some(attr.value_data as i64),
            TYPE_STRING => pool.get(attr.value_data as usize).parse::<i64>().ok(),
            _ => {
                if attr.raw_value_index != 0xFFFFFFFF {
                    pool.get(attr.raw_value_index).parse::<i64>().ok()
                } else {
                    None
                }
            }
        }
    };

    match element_name {
        "manifest" => {
            for attr in &attributes {
                let attr_name = pool.get(attr.name_index);
                match attr_name {
                    "package" => {
                        result.package_name = get_string_value(attr);
                    }
                    "versionCode" => {
                        if let Some(v) = get_int_value(attr) {
                            result.version_code = v;
                        }
                    }
                    "versionName" => {
                        result.version_name = get_string_value(attr);
                    }
                    _ => {
                        // Try resource ID-based lookup
                        if let Some(res_id) = get_attr_resource_id(attr.name_index) {
                            match res_id {
                                ATTR_VERSION_CODE => {
                                    if let Some(v) = get_int_value(attr) {
                                        result.version_code = v;
                                    }
                                }
                                ATTR_VERSION_NAME => {
                                    result.version_name = get_string_value(attr);
                                }
                                _ => {}
                            }
                        }
                    }
                }
            }
        }
        "uses-sdk" => {
            for attr in &attributes {
                let attr_name = pool.get(attr.name_index);
                match attr_name {
                    "minSdkVersion" => {
                        if let Some(v) = get_int_value(attr) {
                            result.min_sdk = v as i32;
                        }
                    }
                    "targetSdkVersion" => {
                        if let Some(v) = get_int_value(attr) {
                            result.target_sdk = v as i32;
                        }
                    }
                    _ => {
                        if let Some(res_id) = get_attr_resource_id(attr.name_index) {
                            match res_id {
                                ATTR_MIN_SDK_VERSION => {
                                    if let Some(v) = get_int_value(attr) {
                                        result.min_sdk = v as i32;
                                    }
                                }
                                ATTR_TARGET_SDK_VERSION => {
                                    if let Some(v) = get_int_value(attr) {
                                        result.target_sdk = v as i32;
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                }
            }
        }
        "uses-permission" | "uses-permission-sdk-23" => {
            for attr in &attributes {
                let attr_name = pool.get(attr.name_index);
                if attr_name == "name" {
                    let perm = get_string_value(attr);
                    if !perm.is_empty() && !result.permissions.contains(&perm) {
                        result.permissions.push(perm);
                    }
                } else if let Some(res_id) = get_attr_resource_id(attr.name_index) {
                    if res_id == ATTR_NAME {
                        let perm = get_string_value(attr);
                        if !perm.is_empty() && !result.permissions.contains(&perm) {
                            result.permissions.push(perm);
                        }
                    }
                }
            }
        }
        "application" => {
            for attr in &attributes {
                let attr_name = pool.get(attr.name_index);
                if attr_name == "label" {
                    result.label = get_string_value(attr);
                } else if let Some(res_id) = get_attr_resource_id(attr.name_index) {
                    if res_id == ATTR_LABEL {
                        result.label = get_string_value(attr);
                    }
                }
            }
        }
        _ => {}
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_invalid_magic() {
        let data = vec![0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
        let result = parse_manifest(&data[..]);
        assert!(result.is_err());
    }

    #[test]
    fn test_too_short() {
        let data = vec![0x03, 0x00];
        let result = parse_manifest(&data[..]);
        assert!(result.is_err());
    }

    #[test]
    fn test_manifest_data_default() {
        let data = ManifestData::default();
        assert!(data.package_name.is_empty());
        assert_eq!(data.version_code, 0);
        assert!(data.permissions.is_empty());
    }
}
