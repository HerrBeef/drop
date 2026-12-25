use serde::{Deserialize, Serialize};

/// Screen size class based on smallest width in dp.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScreenSizeClass {
    /// Phones (< 600dp smallest width)
    Compact,
    /// Large phones / small tablets (600-839dp)
    Medium,
    /// Tablets (840-599dp... actually 840dp+)
    Expanded,
    /// Large tablets / foldables unfolded (1200dp+)
    Large,
}

impl ScreenSizeClass {
    /// Determines the screen size class from smallest width in dp.
    #[allow(dead_code)]
    pub fn from_smallest_width_dp(width_dp: i32) -> Self {
        match width_dp {
            0..=599 => Self::Compact,
            600..=839 => Self::Medium,
            840..=1199 => Self::Expanded,
            _ => Self::Large,
        }
    }

    /// Returns the display name.
    #[allow(dead_code)]
    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Compact => "Phone",
            Self::Medium => "Large Phone / Small Tablet",
            Self::Expanded => "Tablet",
            Self::Large => "Large Tablet / Foldable",
        }
    }

    /// Returns true if this is a tablet-class device.
    #[allow(dead_code)]
    pub fn is_tablet(&self) -> bool {
        matches!(self, Self::Expanded | Self::Large)
    }
}

/// Screen density class.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DensityClass {
    Ldpi,    // ~120 dpi
    Mdpi,    // ~160 dpi
    Hdpi,    // ~240 dpi
    Xhdpi,   // ~320 dpi
    Xxhdpi,  // ~480 dpi
    Xxxhdpi, // ~640 dpi
}

impl DensityClass {
    /// Determines density class from density in dpi.
    #[allow(dead_code)]
    pub fn from_dpi(dpi: i32) -> Self {
        match dpi {
            0..=160 => Self::Mdpi,
            161..=240 => Self::Hdpi,
            241..=320 => Self::Xhdpi,
            321..=480 => Self::Xxhdpi,
            _ => Self::Xxxhdpi,
        }
    }

    /// Returns the density qualifier string.
    #[allow(dead_code)]
    pub fn qualifier(&self) -> &'static str {
        match self {
            Self::Ldpi => "ldpi",
            Self::Mdpi => "mdpi",
            Self::Hdpi => "hdpi",
            Self::Xhdpi => "xhdpi",
            Self::Xxhdpi => "xxhdpi",
            Self::Xxxhdpi => "xxxhdpi",
        }
    }
}

/// Android version information.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AndroidVersionInfo {
    pub sdk_int: i32,
    pub version_release: String,
    pub codename: String,
}

impl AndroidVersionInfo {
    /// Returns the Android version name (e.g., "14" for SDK 34).
    #[allow(dead_code)]
    pub fn version_name(&self) -> String {
        match self.sdk_int {
            34 => "14".into(),
            33 => "13".into(),
            32 => "12L".into(),
            31 => "12".into(),
            30 => "11".into(),
            29 => "10".into(),
            28 => "9 (Pie)".into(),
            27 | 26 => "8 (Oreo)".into(),
            25 | 24 => "7 (Nougat)".into(),
            23 => "6 (Marshmallow)".into(),
            22 | 21 => "5 (Lollipop)".into(),
            19 | 20 => "4.4 (KitKat)".into(),
            _ => format!("SDK {}", self.sdk_int),
        }
    }

    /// Returns true if the device meets the minimum SDK requirement.
    pub fn meets_min_sdk(&self, min_sdk: i32) -> bool {
        self.sdk_int >= min_sdk
    }

    /// Returns true if the device meets the target SDK requirement.
    pub fn meets_target_sdk(&self, target_sdk: i32) -> bool {
        self.sdk_int >= target_sdk
    }
}

/// Extended device information including screen and compatibility data.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceCompatibilityInfo {
    pub manufacturer: String,
    pub model: String,
    pub device: String,
    pub android_version: AndroidVersionInfo,
    pub supported_abis: Vec<String>,
    pub screen_size_class: ScreenSizeClass,
    pub smallest_width_dp: i32,
    pub density_class: DensityClass,
    pub density_dpi: i32,
    pub screen_width_px: i32,
    pub screen_height_px: i32,
    pub is_tablet: bool,
    pub is_tv: bool,
    pub is_foldable: bool,
}

impl Default for DeviceCompatibilityInfo {
    fn default() -> Self {
        Self {
            manufacturer: String::new(),
            model: String::new(),
            device: String::new(),
            android_version: AndroidVersionInfo {
                sdk_int: 0,
                version_release: String::new(),
                codename: String::new(),
            },
            supported_abis: Vec::new(),
            screen_size_class: ScreenSizeClass::Compact,
            smallest_width_dp: 0,
            density_class: DensityClass::Mdpi,
            density_dpi: 160,
            screen_width_px: 0,
            screen_height_px: 0,
            is_tablet: false,
            is_tv: false,
            is_foldable: false,
        }
    }
}

/// Result of a comprehensive compatibility check.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatibilityReport {
    pub compatible: bool,
    pub device_info: DeviceCompatibilityInfo,
    pub checks: Vec<CompatibilityCheck>,
}

/// A single compatibility check result.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatibilityCheck {
    pub name: String,
    pub passed: bool,
    pub message: String,
}

impl CompatibilityReport {
    /// Creates a compatibility report for an APK against this device.
    pub fn check(
        device: &DeviceCompatibilityInfo,
        apk_min_sdk: i32,
        apk_target_sdk: i32,
        apk_abis: &[String],
    ) -> Self {
        let mut checks = Vec::new();

        // SDK check
        let sdk_ok = device.android_version.meets_min_sdk(apk_min_sdk);
        checks.push(CompatibilityCheck {
            name: "Minimum SDK".into(),
            passed: sdk_ok,
            message: if sdk_ok {
                format!(
                    "Device SDK {} meets minimum {}",
                    device.android_version.sdk_int, apk_min_sdk
                )
            } else {
                format!(
                    "Device SDK {} is below minimum {}",
                    device.android_version.sdk_int, apk_min_sdk
                )
            },
        });

        // ABI check
        let abi_ok = if apk_abis.is_empty() {
            true // No native code, compatible with all
        } else {
            apk_abis
                .iter()
                .any(|abi| device.supported_abis.contains(abi))
        };
        checks.push(CompatibilityCheck {
            name: "ABI Compatibility".into(),
            passed: abi_ok,
            message: if apk_abis.is_empty() {
                "APK has no native code (universal)".into()
            } else if abi_ok {
                format!("Compatible ABI found: [{}]", apk_abis.join(", "))
            } else {
                format!(
                    "No compatible ABI. APK: [{}], Device: [{}]",
                    apk_abis.join(", "),
                    device.supported_abis.join(", ")
                )
            },
        });

        // Target SDK warning (not blocking)
        let target_ok = device.android_version.meets_target_sdk(apk_target_sdk);
        checks.push(CompatibilityCheck {
            name: "Target SDK".into(),
            passed: target_ok,
            message: if target_ok {
                format!(
                    "Device SDK {} meets target {}",
                    device.android_version.sdk_int, apk_target_sdk
                )
            } else {
                format!(
                    "Device SDK {} is below target {} (may have compatibility issues)",
                    device.android_version.sdk_int, apk_target_sdk
                )
            },
        });

        let compatible = checks.iter().all(|c| c.passed || c.name == "Target SDK");

        Self {
            compatible,
            device_info: device.clone(),
            checks,
        }
    }

    /// Returns only the failed checks.
    #[allow(dead_code)]
    pub fn failed_checks(&self) -> Vec<&CompatibilityCheck> {
        self.checks.iter().filter(|c| !c.passed).collect()
    }

    /// Returns only the passed checks.
    #[allow(dead_code)]
    pub fn passed_checks(&self) -> Vec<&CompatibilityCheck> {
        self.checks.iter().filter(|c| c.passed).collect()
    }
}

/// Returns device compatibility info.
///
/// On Android, this reads from system services via JNI.
/// On non-Android platforms, returns test data.
pub fn get_device_compatibility_info() -> DeviceCompatibilityInfo {
    #[cfg(target_os = "android")]
    {
        get_device_compatibility_info_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        DeviceCompatibilityInfo {
            manufacturer: "Unknown".into(),
            model: "Test Device".into(),
            device: "test".into(),
            android_version: AndroidVersionInfo {
                sdk_int: 34,
                version_release: "14".into(),
                codename: "UPSIDE_DOWN_CAKE".into(),
            },
            supported_abis: vec!["arm64-v8a".into(), "armeabi-v7a".into()],
            screen_size_class: ScreenSizeClass::Compact,
            smallest_width_dp: 411,
            density_class: DensityClass::Xxhdpi,
            density_dpi: 420,
            screen_width_px: 1080,
            screen_height_px: 2400,
            is_tablet: false,
            is_tv: false,
            is_foldable: false,
        }
    }
}

#[cfg(target_os = "android")]
fn get_device_compatibility_info_android() -> DeviceCompatibilityInfo {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(_) => return DeviceCompatibilityInfo::default(),
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(_) => return DeviceCompatibilityInfo::default(),
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    // Get basic device info from android.os.Build
    let manufacturer = get_build_string(&mut env, "MANUFACTURER");
    let model = get_build_string(&mut env, "MODEL");
    let device = get_build_string(&mut env, "DEVICE");

    // Get Android version info
    let sdk_int = get_build_int(&mut env, "android/os/Build$VERSION", "SDK_INT");
    let version_release = get_build_string_version(&mut env, "RELEASE");

    // Get supported ABIs
    let supported_abis = get_supported_abis(&mut env);

    // Get screen metrics from Resources.DisplayMetrics
    let (smallest_width_dp, density_dpi, screen_width_px, screen_height_px) =
        get_screen_metrics(&mut env, &context);

    let screen_size_class = ScreenSizeClass::from_smallest_width_dp(smallest_width_dp);
    let density_class = DensityClass::from_dpi(density_dpi);

    // Check if TV (leanback feature)
    let is_tv = has_system_feature(&mut env, &context, "android.software.leanback");

    // Check if foldable (window layout feature)
    let is_foldable = has_system_feature(&mut env, &context, "android.hardware.sensor.hinge_angle")
        || smallest_width_dp >= 600 && screen_width_px > screen_height_px * 2;

    DeviceCompatibilityInfo {
        manufacturer,
        model,
        device,
        android_version: AndroidVersionInfo {
            sdk_int,
            version_release,
            codename: String::new(),
        },
        supported_abis,
        screen_size_class,
        smallest_width_dp,
        density_class,
        density_dpi,
        screen_width_px,
        screen_height_px,
        is_tablet: screen_size_class.is_tablet(),
        is_tv,
        is_foldable,
    }
}

#[cfg(target_os = "android")]
fn get_build_string(env: &mut jni::JniEnv, field: &str) -> String {
    let class = match env.find_class("android/os/Build") {
        Ok(c) => c,
        Err(_) => return String::new(),
    };

    match env.get_static_field(class, field, "Ljava/lang/String;") {
        Ok(jni::objects::JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            env.get_string(&jstring)
                .map(|s| s.into())
                .unwrap_or_default()
        }
        _ => String::new(),
    }
}

#[cfg(target_os = "android")]
fn get_build_string_version(env: &mut jni::JniEnv, field: &str) -> String {
    let class = match env.find_class("android/os/Build$VERSION") {
        Ok(c) => c,
        Err(_) => return String::new(),
    };

    match env.get_static_field(class, field, "Ljava/lang/String;") {
        Ok(jni::objects::JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            env.get_string(&jstring)
                .map(|s| s.into())
                .unwrap_or_default()
        }
        _ => String::new(),
    }
}

#[cfg(target_os = "android")]
fn get_build_int(env: &mut jni::JniEnv, class_name: &str, field: &str) -> i32 {
    let class = match env.find_class(class_name) {
        Ok(c) => c,
        Err(_) => return 0,
    };

    match env.get_static_field(class, field, "I") {
        Ok(jni::objects::JValue::Int(v)) => v,
        _ => 0,
    }
}

#[cfg(target_os = "android")]
fn get_supported_abis(env: &mut jni::JniEnv) -> Vec<String> {
    let class = match env.find_class("android/os/Build") {
        Ok(c) => c,
        Err(_) => return Vec::new(),
    };

    match env.get_static_field(class, "SUPPORTED_ABIS", "[Ljava/lang/String;") {
        Ok(jni::objects::JValue::Object(obj)) => {
            let array = jni::objects::JObjectArray::from(obj);
            let len = env.get_array_length(&array).unwrap_or(0);
            let mut abis = Vec::new();
            for i in 0..len {
                if let Ok(obj) = env.get_object_array_element(&array, i) {
                    let jstring = jni::objects::JString::from(obj);
                    if let Ok(s) = env.get_string(&jstring) {
                        abis.push(s.into());
                    }
                }
            }
            abis
        }
        _ => Vec::new(),
    }
}

#[cfg(target_os = "android")]
fn get_screen_metrics(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
) -> (i32, i32, i32, i32) {
    use jni::objects::JValue;

    // Get Resources from context
    let resources = match env.call_method(
        context,
        "getResources",
        "()Landroid/content/res/Resources;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(r)) => r,
        _ => return (0, 160, 0, 0),
    };

    // Get DisplayMetrics
    let metrics = match env.call_method(
        &resources,
        "getDisplayMetrics",
        "()Landroid/util/DisplayMetrics;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(m)) => m,
        _ => return (0, 160, 0, 0),
    };

    let density_dpi = env
        .get_field(&metrics, "densityDpi", "I")
        .ok()
        .and_then(|v| match v {
            jni::objects::JValue::Int(i) => Some(i),
            _ => None,
        })
        .unwrap_or(160);

    let width_px = env
        .get_field(&metrics, "widthPixels", "I")
        .ok()
        .and_then(|v| match v {
            jni::objects::JValue::Int(i) => Some(i),
            _ => None,
        })
        .unwrap_or(0);

    let height_px = env
        .get_field(&metrics, "heightPixels", "I")
        .ok()
        .and_then(|v| match v {
            jni::objects::JValue::Int(i) => Some(i),
            _ => None,
        })
        .unwrap_or(0);

    // Get smallest width from Configuration
    let configuration = match env.call_method(
        &resources,
        "getConfiguration",
        "()Landroid/content/res/Configuration;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(c)) => c,
        _ => return (0, density_dpi, width_px, height_px),
    };

    let smallest_width_dp = env
        .get_field(&configuration, "smallestScreenWidthDp", "I")
        .ok()
        .and_then(|v| match v {
            jni::objects::JValue::Int(i) => Some(i),
            _ => None,
        })
        .unwrap_or(0);

    (smallest_width_dp, density_dpi, width_px, height_px)
}

#[cfg(target_os = "android")]
fn has_system_feature(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    feature: &str,
) -> bool {
    use jni::objects::JValue;

    let package_manager = match env.call_method(
        context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(pm)) => pm,
        _ => return false,
    };

    let feature_str = match env.new_string(feature) {
        Ok(s) => s,
        Err(_) => return false,
    };

    match env.call_method(
        &package_manager,
        "hasSystemFeature",
        "(Ljava/lang/String;)Z",
        &[JValue::Object(&feature_str)],
    ) {
        Ok(jni::objects::JValue::Bool(b)) => b != 0,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_screen_size_class_from_width() {
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(320),
            ScreenSizeClass::Compact
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(411),
            ScreenSizeClass::Compact
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(599),
            ScreenSizeClass::Compact
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(600),
            ScreenSizeClass::Medium
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(720),
            ScreenSizeClass::Medium
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(840),
            ScreenSizeClass::Expanded
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(1000),
            ScreenSizeClass::Expanded
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(1200),
            ScreenSizeClass::Large
        );
        assert_eq!(
            ScreenSizeClass::from_smallest_width_dp(1600),
            ScreenSizeClass::Large
        );
    }

    #[test]
    fn test_screen_size_class_display_name() {
        assert_eq!(ScreenSizeClass::Compact.display_name(), "Phone");
        assert_eq!(ScreenSizeClass::Expanded.display_name(), "Tablet");
        assert_eq!(
            ScreenSizeClass::Large.display_name(),
            "Large Tablet / Foldable"
        );
    }

    #[test]
    fn test_screen_size_class_is_tablet() {
        assert!(!ScreenSizeClass::Compact.is_tablet());
        assert!(!ScreenSizeClass::Medium.is_tablet());
        assert!(ScreenSizeClass::Expanded.is_tablet());
        assert!(ScreenSizeClass::Large.is_tablet());
    }

    #[test]
    fn test_density_class_from_dpi() {
        assert_eq!(DensityClass::from_dpi(120), DensityClass::Mdpi);
        assert_eq!(DensityClass::from_dpi(160), DensityClass::Mdpi);
        assert_eq!(DensityClass::from_dpi(240), DensityClass::Hdpi);
        assert_eq!(DensityClass::from_dpi(320), DensityClass::Xhdpi);
        assert_eq!(DensityClass::from_dpi(420), DensityClass::Xxhdpi);
        assert_eq!(DensityClass::from_dpi(480), DensityClass::Xxhdpi);
        assert_eq!(DensityClass::from_dpi(640), DensityClass::Xxxhdpi);
    }

    #[test]
    fn test_density_class_qualifier() {
        assert_eq!(DensityClass::Mdpi.qualifier(), "mdpi");
        assert_eq!(DensityClass::Xhdpi.qualifier(), "xhdpi");
        assert_eq!(DensityClass::Xxhdpi.qualifier(), "xxhdpi");
    }

    #[test]
    fn test_android_version_name() {
        let v34 = AndroidVersionInfo {
            sdk_int: 34,
            version_release: "14".into(),
            codename: String::new(),
        };
        assert_eq!(v34.version_name(), "14");

        let v33 = AndroidVersionInfo {
            sdk_int: 33,
            version_release: "13".into(),
            codename: String::new(),
        };
        assert_eq!(v33.version_name(), "13");

        let v28 = AndroidVersionInfo {
            sdk_int: 28,
            version_release: "9".into(),
            codename: String::new(),
        };
        assert_eq!(v28.version_name(), "9 (Pie)");

        let v99 = AndroidVersionInfo {
            sdk_int: 99,
            version_release: "99".into(),
            codename: String::new(),
        };
        assert_eq!(v99.version_name(), "SDK 99");
    }

    #[test]
    fn test_android_version_meets_min_sdk() {
        let version = AndroidVersionInfo {
            sdk_int: 34,
            version_release: "14".into(),
            codename: String::new(),
        };
        assert!(version.meets_min_sdk(21));
        assert!(version.meets_min_sdk(34));
        assert!(!version.meets_min_sdk(35));
    }

    #[test]
    fn test_android_version_meets_target_sdk() {
        let version = AndroidVersionInfo {
            sdk_int: 34,
            version_release: "14".into(),
            codename: String::new(),
        };
        assert!(version.meets_target_sdk(33));
        assert!(version.meets_target_sdk(34));
        assert!(!version.meets_target_sdk(35));
    }

    #[test]
    fn test_compatibility_report_all_pass() {
        let device = DeviceCompatibilityInfo {
            android_version: AndroidVersionInfo {
                sdk_int: 34,
                version_release: "14".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            ..Default::default()
        };

        let report = CompatibilityReport::check(&device, 24, 34, &["arm64-v8a".into()]);
        assert!(report.compatible);
        assert_eq!(report.failed_checks().len(), 0);
    }

    #[test]
    fn test_compatibility_report_sdk_fail() {
        let device = DeviceCompatibilityInfo {
            android_version: AndroidVersionInfo {
                sdk_int: 28,
                version_release: "9".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            ..Default::default()
        };

        // min_sdk=34 fails, target_sdk=28 passes (device has 28)
        let report = CompatibilityReport::check(&device, 34, 28, &["arm64-v8a".into()]);
        assert!(!report.compatible);
        assert_eq!(report.failed_checks().len(), 1);
        assert_eq!(report.failed_checks()[0].name, "Minimum SDK");
    }

    #[test]
    fn test_compatibility_report_abi_fail() {
        let device = DeviceCompatibilityInfo {
            android_version: AndroidVersionInfo {
                sdk_int: 34,
                version_release: "14".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            ..Default::default()
        };

        let report = CompatibilityReport::check(&device, 24, 34, &["x86_64".into()]);
        assert!(!report.compatible);
        assert!(
            report
                .failed_checks()
                .iter()
                .any(|c| c.name == "ABI Compatibility")
        );
    }

    #[test]
    fn test_compatibility_report_no_native_code() {
        let device = DeviceCompatibilityInfo {
            android_version: AndroidVersionInfo {
                sdk_int: 34,
                version_release: "14".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            ..Default::default()
        };

        // Empty ABIs = no native code = universal
        let report = CompatibilityReport::check(&device, 24, 34, &[]);
        assert!(report.compatible);
    }

    #[test]
    fn test_compatibility_report_target_sdk_warning() {
        let device = DeviceCompatibilityInfo {
            android_version: AndroidVersionInfo {
                sdk_int: 30,
                version_release: "11".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            ..Default::default()
        };

        // Min SDK 24 passes, but target SDK 34 fails (warning only)
        let report = CompatibilityReport::check(&device, 24, 34, &["arm64-v8a".into()]);
        // Target SDK failure is a warning, not blocking
        assert!(report.compatible);
        assert!(
            report
                .failed_checks()
                .iter()
                .any(|c| c.name == "Target SDK")
        );
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_get_device_compatibility_info_non_android() {
        let info = get_device_compatibility_info();
        assert_eq!(info.manufacturer, "Unknown");
        assert_eq!(info.android_version.sdk_int, 34);
        assert_eq!(info.screen_size_class, ScreenSizeClass::Compact);
        assert!(!info.is_tablet);
        assert!(!info.is_tv);
    }

    #[test]
    fn test_screen_size_class_serialization() {
        assert_eq!(
            serde_json::to_string(&ScreenSizeClass::Compact).unwrap(),
            "\"compact\""
        );
        assert_eq!(
            serde_json::to_string(&ScreenSizeClass::Expanded).unwrap(),
            "\"expanded\""
        );
    }

    #[test]
    fn test_density_class_serialization() {
        assert_eq!(
            serde_json::to_string(&DensityClass::Xxhdpi).unwrap(),
            "\"xxhdpi\""
        );
    }

    #[test]
    fn test_device_compatibility_info_serialization() {
        let info = DeviceCompatibilityInfo {
            manufacturer: "Google".into(),
            model: "Pixel 8".into(),
            android_version: AndroidVersionInfo {
                sdk_int: 34,
                version_release: "14".into(),
                codename: String::new(),
            },
            supported_abis: vec!["arm64-v8a".into()],
            screen_size_class: ScreenSizeClass::Compact,
            smallest_width_dp: 411,
            density_class: DensityClass::Xxhdpi,
            density_dpi: 420,
            screen_width_px: 1080,
            screen_height_px: 2400,
            is_tablet: false,
            is_tv: false,
            is_foldable: false,
            ..Default::default()
        };

        let json = serde_json::to_string(&info).expect("Failed to serialize");
        assert!(json.contains("manufacturer"));
        assert!(json.contains("androidVersion"));
        assert!(json.contains("screenSizeClass"));
        assert!(json.contains("smallestWidthDp"));
        assert!(json.contains("densityClass"));
        assert!(json.contains("isTablet"));

        let deserialized: DeviceCompatibilityInfo =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.manufacturer, "Google");
        assert_eq!(deserialized.android_version.sdk_int, 34);
    }

    #[test]
    fn test_compatibility_report_serialization() {
        let device = DeviceCompatibilityInfo::default();
        let report = CompatibilityReport::check(&device, 24, 34, &[]);

        let json = serde_json::to_string(&report).expect("Failed to serialize");
        assert!(json.contains("compatible"));
        assert!(json.contains("deviceInfo"));
        assert!(json.contains("checks"));
    }

    #[test]
    fn test_compatibility_check_serialization() {
        let check = CompatibilityCheck {
            name: "Minimum SDK".into(),
            passed: true,
            message: "Device SDK 34 meets minimum 24".into(),
        };

        let json = serde_json::to_string(&check).expect("Failed to serialize");
        assert!(json.contains("\"passed\":true"));
        assert!(json.contains("message"));
    }
}
