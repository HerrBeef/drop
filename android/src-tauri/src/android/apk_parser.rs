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
/// On Android and desktop, this uses the `apk-info` crate (to be integrated).
/// Currently returns an error pointing to the not-yet-implemented parser.
pub fn parse_apk<P: AsRef<Path>>(_path: P) -> Result<ApkMetadata, String> {
    // TODO: Integrate apk-info crate for real APK parsing.
    // The apk-info crate (https://crates.io/crates/apk-info) provides:
    // - AXML parsing for AndroidManifest.xml
    // - Package name, versionCode, versionName extraction
    // - minSdk/targetSdk from uses-sdk
    // - Native ABI detection from lib/ directory
    // - Permission extraction
    // - Certificate/signature info
    Err("APK parsing not yet implemented — apk-info crate integration pending".into())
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
        assert!(json.contains("nativeAbis"));
        assert!(json.contains("hasNativeCode"));

        let deserialized: ApkMetadata =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
        assert_eq!(deserialized.version_code, 42);
        assert_eq!(deserialized.min_sdk, 24);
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
