use serde::{Deserialize, Serialize};

/// Information about an installed Android package.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPackage {
    pub package_name: String,
    pub version_code: i64,
    pub version_name: String,
    pub first_install_time: i64,
    pub last_update_time: i64,
}

/// Result of checking whether a package is installed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageInstallStatus {
    pub package_name: String,
    pub installed: bool,
    pub version_code: Option<i64>,
}

/// Lists all installed packages on the device.
///
/// On Android, this queries `PackageManager.getInstalledPackages()`.
/// On non-Android platforms (for testing), returns an empty list.
pub fn list_installed_packages() -> Vec<InstalledPackage> {
    #[cfg(target_os = "android")]
    {
        list_installed_packages_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        Vec::new()
    }
}

/// Checks whether a specific package is installed.
pub fn is_package_installed(package_name: &str) -> PackageInstallStatus {
    #[cfg(target_os = "android")]
    {
        is_package_installed_android(package_name)
    }

    #[cfg(not(target_os = "android"))]
    {
        PackageInstallStatus {
            package_name: package_name.to_string(),
            installed: false,
            version_code: None,
        }
    }
}

/// Compares two version codes and returns true if `new_version` is newer.
pub fn is_newer_version(installed: i64, available: i64) -> bool {
    available > installed
}

#[cfg(target_os = "android")]
fn list_installed_packages_android() -> Vec<InstalledPackage> {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    let package_manager = match env.call_method(
        &context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(pm)) => pm,
        _ => return Vec::new(),
    };

    let packages = match env.call_method(
        &package_manager,
        "getInstalledPackages",
        "(I)Ljava/util/List;",
        &[JValue::Int(0)],
    ) {
        Ok(jni::objects::JValue::Object(list)) => list,
        _ => return Vec::new(),
    };

    parse_package_list(&mut env, &packages)
}

#[cfg(target_os = "android")]
fn is_package_installed_android(package_name: &str) -> PackageInstallStatus {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    let package_manager = match env.call_method(
        &context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(pm)) => pm,
        _ => {
            return PackageInstallStatus {
                package_name: package_name.to_string(),
                installed: false,
                version_code: None,
            };
        }
    };

    let pkg_name = match env.new_string(package_name) {
        Ok(s) => s,
        Err(_) => {
            return PackageInstallStatus {
                package_name: package_name.to_string(),
                installed: false,
                version_code: None,
            };
        }
    };

    let result = env.call_method(
        &package_manager,
        "getPackageInfo",
        "(Ljava/lang/String;I)Landroid/content/pm/PackageInfo;",
        &[JValue::Object(&pkg_name), JValue::Int(0)],
    );

    match result {
        Ok(jni::objects::JValue::Object(package_info)) => {
            let version_code = env
                .get_field(&package_info, "versionCode", "I")
                .ok()
                .and_then(|v| match v {
                    jni::objects::JValue::Int(i) => Some(i as i64),
                    _ => None,
                });

            PackageInstallStatus {
                package_name: package_name.to_string(),
                installed: true,
                version_code,
            }
        }
        _ => PackageInstallStatus {
            package_name: package_name.to_string(),
            installed: false,
            version_code: None,
        },
    }
}

#[cfg(target_os = "android")]
fn parse_package_list(
    env: &mut jni::JniEnv,
    list: &jni::objects::JObject,
) -> Vec<InstalledPackage> {
    let size = match env.call_method(list, "size", "()I", &[]) {
        Ok(jni::objects::JValue::Int(s)) => s,
        _ => return Vec::new(),
    };

    let mut packages = Vec::new();
    for i in 0..size {
        let pkg = match env.call_method(
            list,
            "get",
            "(I)Ljava/lang/Object;",
            &[jni::objects::JValue::Int(i)],
        ) {
            Ok(jni::objects::JValue::Object(obj)) => obj,
            _ => continue,
        };

        let package_name = env
            .get_field(&pkg, "packageName", "Ljava/lang/String;")
            .ok()
            .and_then(|v| match v {
                jni::objects::JValue::Object(obj) => {
                    let jstring = jni::objects::JString::from(obj);
                    env.get_string(&jstring).ok().map(|s| s.into())
                }
                _ => None,
            })
            .unwrap_or_default();

        let version_code = env
            .get_field(&pkg, "versionCode", "I")
            .ok()
            .and_then(|v| match v {
                jni::objects::JValue::Int(v) => Some(v as i64),
                _ => None,
            })
            .unwrap_or(0);

        packages.push(InstalledPackage {
            package_name,
            version_code,
            version_name: String::new(),
            first_install_time: 0,
            last_update_time: 0,
        });
    }

    packages
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_newer_version() {
        assert!(is_newer_version(1, 2));
        assert!(is_newer_version(100, 101));
        assert!(!is_newer_version(2, 1));
        assert!(!is_newer_version(5, 5));
        assert!(!is_newer_version(0, 0));
    }

    #[test]
    fn test_is_newer_version_large_numbers() {
        assert!(is_newer_version(2_147_483_646, 2_147_483_647));
        assert!(!is_newer_version(2_147_483_647, 2_147_483_646));
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_list_installed_packages_non_android() {
        let packages = list_installed_packages();
        assert!(packages.is_empty());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_is_package_installed_non_android() {
        let status = is_package_installed("com.example.app");
        assert_eq!(status.package_name, "com.example.app");
        assert!(!status.installed);
        assert!(status.version_code.is_none());
    }

    #[test]
    fn test_installed_package_serialization() {
        let pkg = InstalledPackage {
            package_name: "com.example.game".into(),
            version_code: 42,
            version_name: "1.2.0".into(),
            first_install_time: 1735689600000,
            last_update_time: 1735689600000,
        };

        let json = serde_json::to_string(&pkg).expect("Failed to serialize");
        assert!(json.contains("com.example.game"));
        assert!(json.contains("versionCode"));
        assert!(json.contains("42"));

        let deserialized: InstalledPackage =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
        assert_eq!(deserialized.version_code, 42);
    }

    #[test]
    fn test_package_install_status_serialization() {
        let status = PackageInstallStatus {
            package_name: "com.example.game".into(),
            installed: true,
            version_code: Some(42),
        };

        let json = serde_json::to_string(&status).expect("Failed to serialize");
        assert!(json.contains("\"installed\":true"));
        assert!(json.contains("\"versionCode\":42"));

        let not_installed = PackageInstallStatus {
            package_name: "com.example.app".into(),
            installed: false,
            version_code: None,
        };

        let json = serde_json::to_string(&not_installed).expect("Failed to serialize");
        assert!(json.contains("\"installed\":false"));
        assert!(json.contains("\"versionCode\":null"));
    }
}
