use serde::{Deserialize, Serialize};
use std::path::Path;

/// Metadata extracted from an APK file.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApkMetadata {
    pub package_name: String,
    pub version_code: i64,
    pub version_name: String,
    pub min_sdk: i32,
    pub target_sdk: i32,
    pub compile_sdk: i32,
    pub native_abis: Vec<String>,
    pub permissions: Vec<String>,
    pub label: String,
    pub has_native_code: bool,
}

/// Supported Android ABI strings.
pub const KNOWN_ABIS: &[&str] = &["arm64-v8a", "armeabi-v7a", "x86", "x86_64"];

/// Result of checking APK compatibility with a device.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatibilityResult {
    pub compatible: bool,
    pub reasons: Vec<String>,
    pub matched_abi: Option<String>,
}

/// Checks if an APK is compatible with a device given its SDK and ABIs.
pub fn check_compatibility(
    apk_min_sdk: i32,
    apk_abis: &[String],
    device_sdk: i32,
    device_abis: &[String],
) -> CompatibilityResult {
    let mut reasons = Vec::new();

    if device_sdk < apk_min_sdk {
        reasons.push(format!(
            "Device SDK {device_sdk} is below required minimum SDK {apk_min_sdk}"
        ));
    }

    let matched_abi = if apk_abis.is_empty() {
        // No native code — compatible with any ABI
        Some("universal".to_string())
    } else {
        // Find the best matching ABI (prefer device ABI order)
        device_abis
            .iter()
            .find(|device_abi| apk_abis.contains(device_abi))
            .cloned()
    };

    if !apk_abis.is_empty() && matched_abi.is_none() {
        reasons.push(format!(
            "No compatible ABI. APK supports: [{}], device supports: [{}]",
            apk_abis.join(", "),
            device_abis.join(", ")
        ));
    }

    CompatibilityResult {
        compatible: reasons.is_empty(),
        reasons,
        matched_abi,
    }
}

/// Parses an APK file and extracts metadata.
///
/// Extracts from the binary AndroidManifest.xml (AXML):
/// - Package name, versionCode, versionName
/// - minSdk, targetSdk
/// - Requested permissions
/// - Application label
///
/// Also extracts native ABIs from the lib/ directory via ZIP inspection.
///
/// Supports: APK, XAPK, APKM, APKS (split formats extract base APK first).
/// AAB files are not supported.
pub fn parse_apk<P: AsRef<Path>>(path: P) -> Result<ApkMetadata, String> {
    let path = path.as_ref();
    let file_type = ApkFileType::from_path(path);

    match file_type {
        ApkFileType::Apk => parse_single_apk(path),
        ApkFileType::Xapk | ApkFileType::Apkm | ApkFileType::Apks => {
            parse_split_apk(path, file_type)
        }
        ApkFileType::Aab => Err("AAB parsing is not supported — convert to APK first".into()),
        ApkFileType::Unknown => Err(format!("Unknown file type: {}", path.display())),
    }
}

/// Parse a single APK file.
///
/// Extracts metadata from the binary AndroidManifest.xml (AXML format)
/// and native ABIs from the lib/ directory via ZIP inspection.
fn parse_single_apk(path: &Path) -> Result<ApkMetadata, String> {
    use std::io::Read;

    // Extract native ABIs from lib/ directory using zip inspection
    let native_abis = extract_native_abis_from_zip(path);
    let has_native_code = !native_abis.is_empty();

    // Parse the binary AndroidManifest.xml and resources.arsc
    let manifest_data = {
        let file = std::fs::File::open(path).map_err(|e| format!("Failed to open APK: {e}"))?;
        let mut archive =
            zip::ZipArchive::new(file).map_err(|e| format!("Failed to read APK archive: {e}"))?;

        // Parse resources.arsc for resource reference resolution (optional)
        let resource_table = archive
            .by_name("resources.arsc")
            .ok()
            .and_then(|mut entry| {
                let mut bytes = Vec::new();
                entry.read_to_end(&mut bytes).ok()?;
                crate::android::arsc_parser::parse_resources(&bytes).ok()
            });

        let mut manifest_entry = archive
            .by_name("AndroidManifest.xml")
            .map_err(|e| format!("AndroidManifest.xml not found: {e}"))?;

        let mut manifest_bytes = Vec::new();
        manifest_entry
            .read_to_end(&mut manifest_bytes)
            .map_err(|e| format!("Failed to read manifest: {e}"))?;

        crate::android::axml_parser::parse_manifest(&manifest_bytes[..], resource_table.as_ref())
            .unwrap_or_default()
    };

    let min_sdk = if manifest_data.min_sdk > 0 {
        manifest_data.min_sdk
    } else {
        1
    };
    let target_sdk = if manifest_data.target_sdk > 0 {
        manifest_data.target_sdk
    } else {
        min_sdk
    };

    Ok(ApkMetadata {
        package_name: manifest_data.package_name,
        version_code: manifest_data.version_code,
        version_name: manifest_data.version_name,
        min_sdk,
        target_sdk,
        compile_sdk: manifest_data.compile_sdk,
        native_abis,
        permissions: manifest_data.permissions,
        label: manifest_data.label,
        has_native_code,
    })
}

/// Parse a split APK format (XAPK/APKM/APKS) by extracting and parsing the base APK.
fn parse_split_apk(path: &Path, _file_type: ApkFileType) -> Result<ApkMetadata, String> {
    use std::io::Read;

    let file = std::fs::File::open(path).map_err(|e| format!("Failed to open split APK: {e}"))?;

    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("Failed to read split APK archive: {e}"))?;

    // Find the base APK (usually manifest.json for XAPK, or the largest .apk file)
    let mut base_apk_data: Option<Vec<u8>> = None;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Failed to read archive entry: {e}"))?;

        let name = entry.name().to_string();

        // For XAPK, look for the main APK referenced in manifest.json
        // For APKM/APKS, look for the largest .apk file (usually the base)
        if name.ends_with(".apk") {
            let mut data = Vec::new();
            entry
                .read_to_end(&mut data)
                .map_err(|e| format!("Failed to read APK entry: {e}"))?;

            // Use the first/largest APK as the base
            if base_apk_data.is_none() || data.len() > base_apk_data.as_ref().unwrap().len() {
                base_apk_data = Some(data);
            }
        }
    }

    let apk_data = base_apk_data.ok_or("No APK file found in split archive")?;

    // Write to temp file and parse
    let temp_dir = std::env::temp_dir();
    let temp_path = temp_dir.join(format!("headwater_apk_parse_{}.apk", uuid::Uuid::new_v4()));
    std::fs::write(&temp_path, &apk_data).map_err(|e| format!("Failed to write temp APK: {e}"))?;

    let result = parse_single_apk(&temp_path);

    // Clean up temp file
    let _ = std::fs::remove_file(&temp_path);

    result
}

/// Extract native ABIs from the APK's lib/ directory using zip archive inspection.
fn extract_native_abis_from_zip(path: &Path) -> Vec<String> {
    let mut abis = Vec::new();

    let file = match std::fs::File::open(path) {
        Ok(f) => f,
        Err(_) => return abis,
    };

    let mut archive = match zip::ZipArchive::new(file) {
        Ok(a) => a,
        Err(_) => return abis,
    };

    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            let name = entry.name();
            if name.starts_with("lib/") {
                let parts: Vec<&str> = name.split('/').collect();
                if parts.len() >= 3 {
                    let abi = parts[1];
                    if KNOWN_ABIS.contains(&abi) && !abis.iter().any(|a| a == abi) {
                        abis.push(abi.to_string());
                    }
                }
            }
        }
    }

    abis
}

/// Validates that a package name follows Android conventions.
pub fn is_valid_package_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 255 {
        return false;
    }

    let segments: Vec<&str> = name.split('.').collect();
    if segments.len() < 2 {
        return false;
    }

    for segment in &segments {
        if segment.is_empty() {
            return false;
        }
        let first = segment.chars().next().unwrap();
        if !first.is_ascii_alphabetic() && first != '_' {
            return false;
        }
        if !segment
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
        {
            return false;
        }
    }

    true
}

/// Determines the package file type from its extension.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ApkFileType {
    Apk,
    Xapk,
    Apkm,
    Apks,
    Aab,
    Unknown,
}

impl ApkFileType {
    pub fn from_path<P: AsRef<Path>>(path: P) -> Self {
        let ext = path
            .as_ref()
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        match ext.as_str() {
            "apk" => Self::Apk,
            "xapk" => Self::Xapk,
            "apkm" => Self::Apkm,
            "apks" => Self::Apks,
            "aab" => Self::Aab,
            _ => Self::Unknown,
        }
    }

    /// Returns true if this file type contains split APKs.
    pub fn is_split_format(&self) -> bool {
        matches!(self, Self::Xapk | Self::Apkm | Self::Apks)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_check_compatibility_sdk_too_low() {
        let result = check_compatibility(34, &[], 33, &["arm64-v8a".into()]);
        assert!(!result.compatible);
        assert!(result.reasons[0].contains("SDK 33 is below required minimum SDK 34"));
    }

    #[test]
    fn test_check_compatibility_no_native_code() {
        let result = check_compatibility(21, &[], 34, &["arm64-v8a".into()]);
        assert!(result.compatible);
        assert_eq!(result.matched_abi, Some("universal".into()));
    }

    #[test]
    fn test_check_compatibility_abi_match() {
        let apk_abis = vec!["arm64-v8a".to_string(), "armeabi-v7a".to_string()];
        let device_abis = vec!["arm64-v8a".to_string()];
        let result = check_compatibility(21, &apk_abis, 34, &device_abis);
        assert!(result.compatible);
        assert_eq!(result.matched_abi, Some("arm64-v8a".into()));
    }

    #[test]
    fn test_check_compatibility_abi_mismatch() {
        let apk_abis = vec!["x86_64".to_string()];
        let device_abis = vec!["arm64-v8a".to_string()];
        let result = check_compatibility(21, &apk_abis, 34, &device_abis);
        assert!(!result.compatible);
        assert!(result.reasons[0].contains("No compatible ABI"));
        assert!(result.matched_abi.is_none());
    }

    #[test]
    fn test_check_compatibility_prefers_device_abi_order() {
        let apk_abis = vec!["armeabi-v7a".to_string(), "arm64-v8a".to_string()];
        // Device prefers arm64-v8a (listed first)
        let device_abis = vec!["arm64-v8a".to_string(), "armeabi-v7a".to_string()];
        let result = check_compatibility(21, &apk_abis, 34, &device_abis);
        assert!(result.compatible);
        assert_eq!(result.matched_abi, Some("arm64-v8a".into()));
    }

    #[test]
    fn test_check_compatibility_multiple_reasons() {
        let apk_abis = vec!["x86".to_string()];
        let device_abis = vec!["arm64-v8a".to_string()];
        let result = check_compatibility(34, &apk_abis, 28, &device_abis);
        assert!(!result.compatible);
        assert_eq!(result.reasons.len(), 2);
    }

    #[test]
    fn test_is_valid_package_name() {
        assert!(is_valid_package_name("com.example.app"));
        assert!(is_valid_package_name("org.headwateross.client"));
        assert!(is_valid_package_name("com.example.my_app"));
        assert!(is_valid_package_name("a.b"));

        assert!(!is_valid_package_name(""));
        assert!(!is_valid_package_name("com"));
        assert!(!is_valid_package_name("com..app"));
        assert!(!is_valid_package_name("com.example.123app"));
        assert!(!is_valid_package_name("com.example.my-app"));
        assert!(!is_valid_package_name(".com.example"));
        assert!(!is_valid_package_name("com.example."));
    }

    #[test]
    fn test_apk_file_type_from_path() {
        assert_eq!(ApkFileType::from_path("app.apk"), ApkFileType::Apk);
        assert_eq!(ApkFileType::from_path("app.APK"), ApkFileType::Apk);
        assert_eq!(ApkFileType::from_path("app.xapk"), ApkFileType::Xapk);
        assert_eq!(ApkFileType::from_path("app.apkm"), ApkFileType::Apkm);
        assert_eq!(ApkFileType::from_path("app.apks"), ApkFileType::Apks);
        assert_eq!(ApkFileType::from_path("app.aab"), ApkFileType::Aab);
        assert_eq!(ApkFileType::from_path("app.zip"), ApkFileType::Unknown);
        assert_eq!(ApkFileType::from_path("app"), ApkFileType::Unknown);
    }

    #[test]
    fn test_apk_file_type_is_split_format() {
        assert!(!ApkFileType::Apk.is_split_format());
        assert!(ApkFileType::Xapk.is_split_format());
        assert!(ApkFileType::Apkm.is_split_format());
        assert!(ApkFileType::Apks.is_split_format());
        assert!(!ApkFileType::Aab.is_split_format());
        assert!(!ApkFileType::Unknown.is_split_format());
    }

    #[test]
    fn test_apk_metadata_serialization() {
        let meta = ApkMetadata {
            package_name: "com.example.game".into(),
            version_code: 42,
            version_name: "1.2.0".into(),
            min_sdk: 24,
            target_sdk: 34,
            compile_sdk: 35,
            native_abis: vec!["arm64-v8a".into()],
            permissions: vec!["android.permission.INTERNET".into()],
            label: "Example Game".into(),
            has_native_code: true,
        };

        let json = serde_json::to_string(&meta).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("versionCode"));
        assert!(json.contains("minSdk"));
        assert!(json.contains("targetSdk"));
        assert!(json.contains("compileSdk"));
        assert!(json.contains("nativeAbis"));
        assert!(json.contains("hasNativeCode"));

        let deserialized: ApkMetadata = serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
        assert_eq!(deserialized.version_code, 42);
        assert_eq!(deserialized.min_sdk, 24);
        assert_eq!(deserialized.compile_sdk, 35);
    }

    #[test]
    fn test_compatibility_result_serialization() {
        let result = CompatibilityResult {
            compatible: true,
            reasons: vec![],
            matched_abi: Some("arm64-v8a".into()),
        };

        let json = serde_json::to_string(&result).expect("Failed to serialize");
        assert!(json.contains("\"compatible\":true"));
        assert!(json.contains("matchedAbi"));
    }
}
