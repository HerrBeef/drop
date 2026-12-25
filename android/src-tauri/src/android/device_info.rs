use serde::{Deserialize, Serialize};

/// Device information retrieved from the Android system.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub manufacturer: String,
    pub model: String,
    pub device: String,
    pub android_version: String,
    pub sdk_int: i32,
    pub supported_abis: Vec<String>,
}

/// Returns device information.
///
/// On Android, this reads from `android.os.Build` via JNI.
/// On non-Android platforms (for testing), returns placeholder data.
pub fn get_device_info() -> DeviceInfo {
    #[cfg(target_os = "android")]
    {
        device_info_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        DeviceInfo {
            manufacturer: "Unknown".into(),
            model: "Test Device".into(),
            device: "test".into(),
            android_version: "14".into(),
            sdk_int: 34,
            supported_abis: vec!["arm64-v8a".into()],
        }
    }
}

#[cfg(target_os = "android")]
fn device_info_android() -> DeviceInfo {
    use jni::JniEnv;
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let build_version = get_build_field(&mut env, "VERSION", "RELEASE");
    let sdk_int = get_build_version_sdk(&mut env);
    let manufacturer = get_build_field(&mut env, "", "MANUFACTURER");
    let model = get_build_field(&mut env, "", "MODEL");
    let device = get_build_field(&mut env, "", "DEVICE");
    let abis = get_supported_abis(&mut env);

    DeviceInfo {
        manufacturer,
        model,
        device,
        android_version: build_version,
        sdk_int,
        supported_abis: abis,
    }
}

#[cfg(target_os = "android")]
fn get_build_field(env: &mut jni::JniEnv, class: &str, field: &str) -> String {
    let class_name = if class.is_empty() {
        "android/os/Build".to_string()
    } else {
        format!("android/os/Build${class}")
    };

    let class = match env.find_class(&class_name) {
        Ok(c) => c,
        Err(_) => return String::new(),
    };

    match env.get_static_field(class, field, "Ljava/lang/String;") {
        Ok(value) => {
            if let jni::objects::JValue::Object(obj) = value {
                let jstring = obj.into();
                match env.get_string(&jstring) {
                    Ok(s) => s.into(),
                    Err(_) => String::new(),
                }
            } else {
                String::new()
            }
        }
        Err(_) => String::new(),
    }
}

#[cfg(target_os = "android")]
fn get_build_version_sdk(env: &mut jni::JniEnv) -> i32 {
    let class = match env.find_class("android/os/Build$VERSION") {
        Ok(c) => c,
        Err(_) => return 0,
    };

    match env.get_static_field(class, "SDK_INT", "I") {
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
            let len = match env.get_array_length(&array) {
                Ok(l) => l,
                Err(_) => return Vec::new(),
            };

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_device_info_default() {
        let info = DeviceInfo::default();
        assert_eq!(info.manufacturer, "");
        assert_eq!(info.sdk_int, 0);
        assert!(info.supported_abis.is_empty());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_device_info_non_android() {
        let info = get_device_info();
        assert_eq!(info.manufacturer, "Unknown");
        assert_eq!(info.sdk_int, 34);
        assert!(info.supported_abis.contains(&"arm64-v8a".to_string()));
    }

    #[test]
    fn test_device_info_serialization() {
        let info = DeviceInfo {
            manufacturer: "Google".into(),
            model: "Pixel 8".into(),
            device: "husky".into(),
            android_version: "14".into(),
            sdk_int: 34,
            supported_abis: vec!["arm64-v8a".into(), "armeabi-v7a".into()],
        };

        let json = serde_json::to_string(&info).expect("Failed to serialize");
        assert!(json.contains(" Pixel 8") || json.contains("Pixel 8"));
        assert!(json.contains("arm64-v8a"));

        let deserialized: DeviceInfo =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.manufacturer, "Google");
        assert_eq!(deserialized.sdk_int, 34);
        assert_eq!(deserialized.supported_abis.len(), 2);
    }

    #[test]
    fn test_device_info_camel_case() {
        let info = DeviceInfo {
            manufacturer: "Samsung".into(),
            model: "Galaxy S24".into(),
            device: "e1s".into(),
            android_version: "14".into(),
            sdk_int: 34,
            supported_abis: vec!["arm64-v8a".into()],
        };

        let json = serde_json::to_string(&info).expect("Failed to serialize");
        assert!(json.contains("androidVersion"));
        assert!(json.contains("sdkInt"));
        assert!(json.contains("supportedAbis"));
    }
}
