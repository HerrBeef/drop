use crate::tv_mode_manager::TvCapabilities;

/// Detect TV capabilities from the Android system.
///
/// On Android, this queries PackageManager for LEANBACK feature
/// and checks configuration for touchscreen/D-pad availability.
/// On non-Android platforms (for testing), returns non-TV defaults.
pub fn detect_tv_capabilities() -> TvCapabilities {
    #[cfg(target_os = "android")]
    {
        detect_tv_capabilities_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        TvCapabilities::non_tv()
    }
}

#[cfg(target_os = "android")]
fn detect_tv_capabilities_android() -> TvCapabilities {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let context = ctx.context();
    let context_obj = unsafe { jni::objects::JObject::from_raw(context.cast()) };

    // Check for LEANBACK feature
    let supports_leanback = has_system_feature(&mut env, &context_obj, "android.software.leanback");

    // Check for TV feature
    let is_tv_feature = has_system_feature(&mut env, &context_obj, "android.software.live_tv");

    // Check touchscreen availability
    let supports_touch = has_system_feature(&mut env, &context_obj, "android.hardware.touchscreen");

    // Check for D-pad
    let has_dpad = has_system_feature(&mut env, &context_obj, "android.hardware.gamepad")
        || has_system_feature(&mut env, &context_obj, "android.hardware.dpad");

    // Get device model
    let device_model = get_build_field(&mut env, "MODEL");

    // Get SDK int
    let sdk_int = get_sdk_int(&mut env);

    // Determine screen size class
    let screen_size_class = if supports_leanback || is_tv_feature {
        "xlarge".to_string()
    } else {
        "normal".to_string()
    };

    let is_tv = supports_leanback || is_tv_feature;

    TvCapabilities {
        is_tv,
        supports_leanback,
        supports_touch,
        has_dpad,
        screen_size_class,
        device_model,
        sdk_int,
    }
}

#[cfg(target_os = "android")]
fn has_system_feature(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    feature: &str,
) -> bool {
    use jni::objects::JValue;

    // Get PackageManager
    let pm = match env.call_method(
        context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(JValue::Object(obj)) => obj,
        _ => return false,
    };

    // Create feature string
    let feature_jstr = match env.new_string(feature) {
        Ok(s) => s,
        Err(_) => return false,
    };

    // Call hasSystemFeature
    match env.call_method(
        &pm,
        "hasSystemFeature",
        "(Ljava/lang/String;)Z",
        &[JValue::Object(&feature_jstr.into())],
    ) {
        Ok(JValue::Bool(b)) => b,
        _ => false,
    }
}

#[cfg(target_os = "android")]
fn get_build_field(env: &mut jni::JniEnv, field: &str) -> String {
    use jni::objects::JValue;

    let class = match env.find_class("android/os/Build") {
        Ok(c) => c,
        Err(_) => return String::new(),
    };

    match env.get_static_field(&class, field, "Ljava/lang/String;") {
        Ok(JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            env.get_string(&jstring)
                .map(|s| s.into())
                .unwrap_or_default()
        }
        _ => String::new(),
    }
}

#[cfg(target_os = "android")]
fn get_sdk_int(env: &mut jni::JniEnv) -> i32 {
    use jni::objects::JValue;

    let class = match env.find_class("android/os/Build$VERSION") {
        Ok(c) => c,
        Err(_) => return 0,
    };

    match env.get_static_field(&class, "SDK_INT", "I") {
        Ok(JValue::Int(v)) => v,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_returns_non_tv() {
        let caps = detect_tv_capabilities();
        assert!(!caps.is_tv);
        assert!(!caps.supports_leanback);
        assert!(caps.supports_touch);
    }
}
