use crate::device_compat::{
    CompatibilityReport, DeviceCompatibilityInfo, get_device_compatibility_info,
};

#[tauri::command]
pub fn get_device_compatibility_info_command() -> DeviceCompatibilityInfo {
    get_device_compatibility_info()
}

#[tauri::command]
pub fn check_device_compatibility(
    apk_min_sdk: i32,
    apk_target_sdk: i32,
    apk_abis: Vec<String>,
) -> CompatibilityReport {
    let device = get_device_compatibility_info();
    CompatibilityReport::check(&device, apk_min_sdk, apk_target_sdk, &apk_abis)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_get_device_compatibility_info_command() {
        let info = get_device_compatibility_info_command();
        assert_eq!(info.manufacturer, "Unknown");
        assert_eq!(info.android_version.sdk_int, 34);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_check_device_compatibility() {
        let report = check_device_compatibility(24, 34, vec!["arm64-v8a".into()]);
        assert!(report.compatible);

        let report = check_device_compatibility(99, 99, vec!["x86".into()]);
        assert!(!report.compatible);
    }
}
