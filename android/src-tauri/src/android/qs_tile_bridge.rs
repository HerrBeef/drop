use serde::{Deserialize, Serialize};

/// Data to update the QS tile on Android.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct QsTileUpdate {
    /// Tile label text
    pub label: String,
    /// Tile subtitle (optional)
    pub subtitle: Option<String>,
    /// Android TileService state (0=UNAVAILABLE, 1=INACTIVE, 2=ACTIVE)
    pub tile_state: i32,
    /// Icon resource name
    pub icon_name: String,
}

/// Request the QS tile to update its state.
///
/// On Android, this would call the TileService via JNI to refresh the tile.
/// On non-Android platforms (for testing), this is a no-op.
#[allow(dead_code)]
pub fn request_tile_update(_update: &QsTileUpdate) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        request_tile_update_android(_update)
    }

    #[cfg(not(target_os = "android"))]
    {
        // No-op on non-Android platforms
        Ok(())
    }
}

#[cfg(target_os = "android")]
fn request_tile_update_android(update: &QsTileUpdate) -> Result<(), String> {
    use jni::JniEnv;
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    // Get the context to request tile update
    let context = ctx.context();
    let context_obj = unsafe { jni::objects::JObject::from_raw(context.cast()) };

    // Create a ComponentName for our tile service
    // This requires the tile service class to be registered in the manifest
    let package_name = get_package_name(&mut env, &context_obj)?;
    let class_name = format!("{package_name}.HeadwaterTileService");

    // Build the ComponentName
    let component = build_component_name(&mut env, &package_name, &class_name)?;

    // Call requestListeningState to refresh the tile
    let result = env.call_method(
        &context_obj,
        "requestListeningState",
        "(Landroid/content/ComponentName;)V",
        &[JValue::Object(&component)],
    );

    match result {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("Failed to request tile update: {e}")),
    }
}

#[cfg(target_os = "android")]
fn get_package_name(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
) -> Result<String, String> {
    use jni::objects::JValue;

    let result = env
        .call_method(context, "getPackageName", "()Ljava/lang/String;", &[])
        .map_err(|e| format!("Failed to get package name: {e}"))?;

    if let JValue::Object(obj) = result {
        let jstring = jni::objects::JString::from(obj);
        let s = env
            .get_string(&jstring)
            .map_err(|e| format!("Failed to convert package name: {e}"))?;
        Ok(s.into())
    } else {
        Err("getPackageName returned non-object".into())
    }
}

#[cfg(target_os = "android")]
fn build_component_name(
    env: &mut jni::JniEnv,
    package_name: &str,
    class_name: &str,
) -> Result<jni::objects::JObject, String> {
    use jni::objects::JValue;

    let pkg_jstr = env
        .new_string(package_name)
        .map_err(|e| format!("Failed to create package name string: {e}"))?;
    let cls_jstr = env
        .new_string(class_name)
        .map_err(|e| format!("Failed to create class name string: {e}"))?;

    let component_class = env
        .find_class("android/content/ComponentName")
        .map_err(|e| format!("Failed to find ComponentName class: {e}"))?;

    let result = env
        .new_object(
            component_class,
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[
                JValue::Object(&pkg_jstr.into()),
                JValue::Object(&cls_jstr.into()),
            ],
        )
        .map_err(|e| format!("Failed to create ComponentName: {e}"))?;

    Ok(result)
}

/// Check if the QS tile service is available on this device.
///
/// On Android, checks if the TileService class can be loaded.
/// On non-Android platforms, returns false.
#[allow(dead_code)]
pub fn is_tile_service_available() -> bool {
    #[cfg(target_os = "android")]
    {
        is_tile_service_available_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        false
    }
}

#[cfg(target_os = "android")]
fn is_tile_service_available_android() -> bool {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    // Try to find the TileService class
    env.find_class("android/service/quicksettings/TileService")
        .is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_qs_tile_update_serialization() {
        let update = QsTileUpdate {
            label: "Downloading (2 downloads)".into(),
            subtitle: Some("50%".into()),
            tile_state: 2,
            icon_name: "ic_qs_download_active".into(),
        };

        let json = serde_json::to_string(&update).expect("serialize");
        assert!(json.contains("\"label\":\"Downloading (2 downloads)\""));
        assert!(json.contains("\"tileState\":2"));
        assert!(json.contains("iconName"));

        let deserialized: QsTileUpdate = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.label, "Downloading (2 downloads)");
        assert_eq!(deserialized.tile_state, 2);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_request_update_noop() {
        let update = QsTileUpdate {
            label: "Test".into(),
            subtitle: None,
            tile_state: 1,
            icon_name: "ic_test".into(),
        };
        assert!(request_tile_update(&update).is_ok());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_tile_service_unavailable() {
        assert!(!is_tile_service_available());
    }
}
