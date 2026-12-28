//! Binary AXML (Android XML) parser for extracting manifest metadata.
//!
//! Parses the binary AndroidManifest.xml format found in APK files to extract:
//! - Package name, versionCode, versionName
//! - minSdkVersion, targetSdkVersion, compileSdkVersion
//! - Requested permissions
//! - Application label (with resource reference resolution)
//!
//! Supports an optional [`ResourceTable`] for resolving resource references
//! like `@string/app_name` to their actual string values.

use std::io::Read;

use super::arsc_parser::ResourceTable;

// Chunk types
const CHUNK_STRING_POOL: u16 = 0x0001;
const CHUNK_RESOURCE_MAP: u16 = 0x0180;
const CHUNK_START_ELEMENT: u16 = 0x0102;

// Attribute value types (from android/util/TypedValue.java)
const TYPE_NULL: u8 = 0x00;
const TYPE_REFERENCE: u8 = 0x01;
const TYPE_ATTRIBUTE: u8 = 0x02;
const TYPE_STRING: u8 = 0x03;
const TYPE_FLOAT: u8 = 0x04;
const TYPE_DIMENSION: u8 = 0x05;
const TYPE_FRACTION: u8 = 0x06;
const TYPE_DYNAMIC_REFERENCE: u8 = 0x07;
const TYPE_DYNAMIC_ATTRIBUTE: u8 = 0x08;
const TYPE_INT_DEC: u8 = 0x10;
const TYPE_INT_HEX: u8 = 0x11;
const TYPE_INT_BOOLEAN: u8 = 0x12;
const TYPE_INT_COLOR_ARGB8: u8 = 0x1c;
const TYPE_INT_COLOR_RGB8: u8 = 0x1d;
const TYPE_INT_COLOR_ARGB4: u8 = 0x1e;
const TYPE_INT_COLOR_RGB4: u8 = 0x1f;

// Android resource IDs for common attributes
const ATTR_NAME: u32 = 0x01010003;
const ATTR_VERSION_CODE: u32 = 0x0101021b;
const ATTR_VERSION_NAME: u32 = 0x0101021c;
const ATTR_MIN_SDK_VERSION: u32 = 0x0101020c;
const ATTR_TARGET_SDK_VERSION: u32 = 0x01010270;
const ATTR_COMPILE_SDK_VERSION: u32 = 0x01010572;
const ATTR_LABEL: u32 = 0x01010001;

/// Parsed manifest data.
#[derive(Debug, Clone, Default)]
pub struct ManifestData {
    pub package_name: String,
    pub version_code: i64,
    pub version_name: String,
    pub min_sdk: i32,
    pub target_sdk: i32,
    pub compile_sdk: i32,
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
                // UTF-16: 2 or 4 bytes for length (high bit = extended), then UTF-16LE data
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
///
/// If `resources` is provided, resource references (e.g., `@string/app_name`)
/// are resolved to their actual string values.
pub fn parse_manifest<R: Read>(
    mut reader: R,
    resources: Option<&ResourceTable>,
) -> Result<ManifestData, String> {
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
                        pool,
                        &resource_map,
                        resources,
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
    pool: &StringPool,
    resource_map: &[u32],
    resources: Option<&ResourceTable>,
    result: &mut ManifestData,
) -> Result<(), String> {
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

    let attrs_offset = offset + 16 + attr_start;

    let mut attributes = Vec::with_capacity(attr_count);
    for i in 0..attr_count {
        let pos = attrs_offset + i * attr_size;
        if pos + 20 > data.len() {
            break;
        }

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

    // Get the resource ID for an attribute name string pool index
    let get_attr_resource_id =
        |name_index: usize| -> Option<u32> { resource_map.get(name_index).copied() };

    // Resolve a resource reference to a string value if possible
    let resolve_reference = |resource_id: u32| -> Option<String> {
        resources.and_then(|r| r.resolve_string(resource_id).map(|s| s.to_string()))
    };

    // Get attribute value as string, handling all value types
    let get_string_value = |attr: &Attribute| -> String {
        // Prefer raw value (the original text from the XML)
        if attr.raw_value_index != 0xFFFFFFFF {
            let raw = pool.get(attr.raw_value_index);
            if !raw.is_empty() {
                return raw.to_string();
            }
        }
        format_typed_value(attr.value_type, attr.value_data, pool, &resolve_reference)
    };

    // Get attribute value as integer
    let get_int_value = |attr: &Attribute| -> Option<i64> {
        match attr.value_type {
            TYPE_INT_DEC | TYPE_INT_HEX | TYPE_INT_BOOLEAN => Some(attr.value_data as i64),
            TYPE_STRING => pool.get(attr.value_data as usize).parse::<i64>().ok(),
            TYPE_REFERENCE | TYPE_DYNAMIC_REFERENCE => {
                // Try to resolve the reference to a string, then parse as int
                if let Some(resolved) = resolve_reference(attr.value_data) {
                    resolved.parse::<i64>().ok()
                } else {
                    None
                }
            }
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
                    "compileSdkVersion" => {
                        if let Some(v) = get_int_value(attr) {
                            result.compile_sdk = v as i32;
                        }
                    }
                    _ => {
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
                                ATTR_COMPILE_SDK_VERSION => {
                                    if let Some(v) = get_int_value(attr) {
                                        result.compile_sdk = v as i32;
                                    }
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
                } else if let Some(res_id) = get_attr_resource_id(attr.name_index)
                    && res_id == ATTR_NAME
                {
                    let perm = get_string_value(attr);
                    if !perm.is_empty() && !result.permissions.contains(&perm) {
                        result.permissions.push(perm);
                    }
                }
            }
        }
        "application" => {
            for attr in &attributes {
                let attr_name = pool.get(attr.name_index);
                if attr_name == "label" {
                    result.label = get_string_value(attr);
                } else if let Some(res_id) = get_attr_resource_id(attr.name_index)
                    && res_id == ATTR_LABEL
                {
                    result.label = get_string_value(attr);
                }
            }
        }
        _ => {}
    }

    Ok(())
}

/// Format a typed value as a string, handling all Android TypedValue types.
fn format_typed_value(
    value_type: u8,
    value_data: u32,
    pool: &StringPool,
    resolve_reference: &dyn Fn(u32) -> Option<String>,
) -> String {
    match value_type {
        TYPE_NULL => String::new(),
        TYPE_REFERENCE | TYPE_DYNAMIC_REFERENCE => {
            // Try to resolve the reference to an actual value
            if let Some(resolved) = resolve_reference(value_data) {
                resolved
            } else {
                format!("@/{:08x}", value_data)
            }
        }
        TYPE_ATTRIBUTE | TYPE_DYNAMIC_ATTRIBUTE => {
            format!("?/{:08x}", value_data)
        }
        TYPE_STRING => pool.get(value_data as usize).to_string(),
        TYPE_FLOAT => format!("{}", f32::from_bits(value_data)),
        TYPE_DIMENSION => format_dimension(value_data),
        TYPE_FRACTION => format_fraction(value_data),
        TYPE_INT_DEC => format!("{}", value_data as i32),
        TYPE_INT_HEX => format!("0x{:08x}", value_data),
        TYPE_INT_BOOLEAN => {
            if value_data != 0 {
                "true".to_string()
            } else {
                "false".to_string()
            }
        }
        TYPE_INT_COLOR_ARGB8 => format!("#{:08x}", value_data),
        TYPE_INT_COLOR_RGB8 => format!("#{:06x}", value_data & 0xFFFFFF),
        TYPE_INT_COLOR_ARGB4 => format!("#{:04x}", value_data & 0xFFFF),
        TYPE_INT_COLOR_RGB4 => format!("#{:03x}", value_data & 0xFFF),
        _ => format!("<0x{:02x}:{:08x}>", value_type, value_data),
    }
}

/// Format a dimension value (TYPE_DIMENSION).
/// The data is packed as: mantissa (24 bits) | complexity (4 bits) | unit (4 bits)
fn format_dimension(data: u32) -> String {
    const UNIT_NAMES: [&str; 6] = ["px", "dp", "sp", "pt", "in", "mm"];
    const MANTISSA_MULT: [f32; 16] = [
        1.0 / (1 << 23) as f32,
        1.0 / (1 << 15) as f32,
        1.0 / (1 << 7) as f32,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
    ];

    let unit = (data & 0xF) as usize;
    let complexity = ((data >> 4) & 0xF) as usize;
    let mantissa = (data >> 8) as i32;

    let unit_name = UNIT_NAMES.get(unit).unwrap_or(&"?");
    let mult = MANTISSA_MULT.get(complexity).unwrap_or(&1.0);
    let value = (mantissa as f32) * mult;

    format!("{value}{unit_name}")
}

/// Format a fraction value (TYPE_FRACTION).
fn format_fraction(data: u32) -> String {
    const UNIT_NAMES: [&str; 2] = ["%", "%p"];
    const MANTISSA_MULT: [f32; 16] = [
        1.0 / (1 << 23) as f32,
        1.0 / (1 << 15) as f32,
        1.0 / (1 << 7) as f32,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
        1.0,
    ];

    let unit = (data & 0xF) as usize;
    let complexity = ((data >> 4) & 0xF) as usize;
    let mantissa = (data >> 8) as i32;

    let unit_name = UNIT_NAMES.get(unit).unwrap_or(&"%");
    let mult = MANTISSA_MULT.get(complexity).unwrap_or(&1.0);
    let value = (mantissa as f32) * mult * 100.0;

    format!("{value}{unit_name}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_invalid_magic() {
        let data = [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
        let result = parse_manifest(&data[..], None);
        assert!(result.is_err());
    }

    #[test]
    fn test_too_short() {
        let data = [0x03, 0x00];
        let result = parse_manifest(&data[..], None);
        assert!(result.is_err());
    }

    #[test]
    fn test_manifest_data_default() {
        let data = ManifestData::default();
        assert!(data.package_name.is_empty());
        assert_eq!(data.version_code, 0);
        assert!(data.permissions.is_empty());
        assert_eq!(data.compile_sdk, 0);
    }

    #[test]
    fn test_format_typed_value_string() {
        let pool = StringPool {
            strings: vec!["hello".to_string(), "world".to_string()],
        };
        let resolve = |_: u32| None;
        assert_eq!(format_typed_value(TYPE_STRING, 0, &pool, &resolve), "hello");
        assert_eq!(format_typed_value(TYPE_STRING, 1, &pool, &resolve), "world");
    }

    #[test]
    fn test_format_typed_value_int() {
        let pool = StringPool { strings: vec![] };
        let resolve = |_: u32| None;
        assert_eq!(format_typed_value(TYPE_INT_DEC, 42, &pool, &resolve), "42");
        assert_eq!(
            format_typed_value(TYPE_INT_HEX, 0xFF, &pool, &resolve),
            "0x000000ff"
        );
        assert_eq!(
            format_typed_value(TYPE_INT_BOOLEAN, 1, &pool, &resolve),
            "true"
        );
        assert_eq!(
            format_typed_value(TYPE_INT_BOOLEAN, 0, &pool, &resolve),
            "false"
        );
    }

    #[test]
    fn test_format_typed_value_reference() {
        let pool = StringPool { strings: vec![] };

        // Without resolver — shows hex format
        let resolve_none = |_: u32| None;
        assert_eq!(
            format_typed_value(TYPE_REFERENCE, 0x7f0b0021, &pool, &resolve_none),
            "@/7f0b0021"
        );

        // With resolver — resolves to actual value
        let resolve_some = |id: u32| {
            if id == 0x7f0b0021 {
                Some("My App".to_string())
            } else {
                None
            }
        };
        assert_eq!(
            format_typed_value(TYPE_REFERENCE, 0x7f0b0021, &pool, &resolve_some),
            "My App"
        );
    }

    #[test]
    fn test_format_typed_value_attribute() {
        let pool = StringPool { strings: vec![] };
        let resolve = |_: u32| None;
        assert_eq!(
            format_typed_value(TYPE_ATTRIBUTE, 0x7f030001, &pool, &resolve),
            "?/7f030001"
        );
    }

    #[test]
    fn test_format_typed_value_color() {
        let pool = StringPool { strings: vec![] };
        let resolve = |_: u32| None;
        assert_eq!(
            format_typed_value(TYPE_INT_COLOR_ARGB8, 0xFF0000FF, &pool, &resolve),
            "#ff0000ff"
        );
        assert_eq!(
            format_typed_value(TYPE_INT_COLOR_RGB8, 0x00FF0000, &pool, &resolve),
            "#ff0000"
        );
    }

    #[test]
    fn test_format_typed_value_float() {
        let pool = StringPool { strings: vec![] };
        let resolve = |_: u32| None;
        let bits = 1.5f32.to_bits();
        assert_eq!(format_typed_value(TYPE_FLOAT, bits, &pool, &resolve), "1.5");
    }

    #[test]
    fn test_format_dimension() {
        // 1.0dp: mantissa=(1<<23), complexity=0, unit=1 (dp)
        let data = (1u32 << 31) | 1;
        let result = format_dimension(data);
        assert!(result.contains("dp"));
    }

    #[test]
    fn test_format_fraction() {
        // 50%: mantissa=(50<<23), complexity=0, unit=0 (%)
        let data = 50u32 << 31;
        let result = format_fraction(data);
        assert!(result.contains('%'));
    }
}
