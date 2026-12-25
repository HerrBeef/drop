use crate::android::device_info::{DeviceInfo, get_device_info};
use crate::android::package_manager::{
    InstalledPackage, PackageInstallStatus, is_newer_version, is_package_installed,
    list_installed_packages,
};

#[tauri::command]
pub fn get_device_info_command() -> DeviceInfo {
    get_device_info()
}

#[tauri::command]
pub fn list_installed_packages_command() -> Vec<InstalledPackage> {
    list_installed_packages()
}

#[tauri::command]
pub fn is_package_installed_command(package_name: String) -> PackageInstallStatus {
    is_package_installed(&package_name)
}

#[tauri::command]
pub fn check_version_newer(installed_version_code: i64, available_version_code: i64) -> bool {
    is_newer_version(installed_version_code, available_version_code)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_get_device_info_command() {
        let info = get_device_info_command();
        assert_eq!(info.manufacturer, "Unknown");
        assert_eq!(info.sdk_int, 34);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_list_installed_packages_command() {
        let packages = list_installed_packages_command();
        assert!(packages.is_empty());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_is_package_installed_command() {
        let status = is_package_installed_command("com.example.app".into());
        assert_eq!(status.package_name, "com.example.app");
        assert!(!status.installed);
    }

    #[test]
    fn test_check_version_newer() {
        assert!(check_version_newer(1, 2));
        assert!(!check_version_newer(2, 1));
        assert!(!check_version_newer(5, 5));
    }
}
