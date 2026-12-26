use serde::{Deserialize, Serialize};

/// Request to update a home screen widget on Android.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct WidgetUpdateRequest {
    /// Widget provider class name
    pub provider_name: String,
    /// Widget type identifier
    pub widget_type: String,
}

/// Request an update for all instances of a widget.
///
/// On Android, this sends a broadcast to the AppWidgetProvider.
/// On non-Android platforms (for testing), this is a no-op.
#[allow(dead_code)]
pub fn request_widget_update(_request: &WidgetUpdateRequest) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        request_widget_update_android(_request)
    }

    #[cfg(not(target_os = "android"))]
    {
        Ok(())
    }
}

#[cfg(target_os = "android")]
fn request_widget_update_android(request: &WidgetUpdateRequest) -> Result<(), String> {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let context = ctx.context();
    let context_obj = unsafe { jni::objects::JObject::from_raw(context.cast()) };

    // Get the AppWidgetManager
    let widget_manager_class = env
        .find_class("android/appwidget/AppWidgetManager")
        .map_err(|e| format!("Failed to find AppWidgetManager: {e}"))?;

    let get_instance = env
        .get_static_method_id(
            &widget_manager_class,
            "getInstance",
            "(Landroid/content/Context;)Landroid/appwidget/AppWidgetManager;",
        )
        .map_err(|e| format!("Failed to get getInstance method: {e}"))?;

    let widget_manager = env
        .call_static_method_unchecked(
            &widget_manager_class,
            get_instance,
            jni::signature::ReturnType::Object,
            &[JValue::Object(&context_obj)],
        )
        .map_err(|e| format!("Failed to get AppWidgetManager instance: {e}"))?;

    let widget_manager_obj = match widget_manager {
        JValue::Object(obj) => obj,
        _ => return Err("getInstance returned non-object".into()),
    };

    // Build ComponentName for the widget provider
    let package_name = get_package_name(&mut env, &context_obj)?;
    let class_name = format!("{package_name}.{}", request.provider_name);

    let pkg_jstr = env
        .new_string(&package_name)
        .map_err(|e| format!("Failed to create package name: {e}"))?;
    let cls_jstr = env
        .new_string(&class_name)
        .map_err(|e| format!("Failed to create class name: {e}"))?;

    let component_class = env
        .find_class("android/content/ComponentName")
        .map_err(|e| format!("Failed to find ComponentName: {e}"))?;

    let component = env
        .new_object(
            &component_class,
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[
                JValue::Object(&pkg_jstr.into()),
                JValue::Object(&cls_jstr.into()),
            ],
        )
        .map_err(|e| format!("Failed to create ComponentName: {e}"))?;

    // Call getAppWidgetIds to get all widget IDs
    let get_ids_method = env
        .get_method_id(
            &widget_manager_class,
            "getAppWidgetIds",
            "(Landroid/content/ComponentName;)[I",
        )
        .map_err(|e| format!("Failed to get getAppWidgetIds method: {e}"))?;

    let ids_result = env
        .call_method_unchecked(
            &widget_manager_obj,
            get_ids_method,
            jni::signature::ReturnType::Array,
            &[JValue::Object(&component)],
        )
        .map_err(|e| format!("Failed to get widget IDs: {e}"))?;

    let ids_array = match ids_result {
        JValue::Object(obj) => obj,
        _ => return Err("getAppWidgetIds returned non-object".into()),
    };

    // Call notifyAppWidgetViewDataChanged for each ID
    let notify_method = env
        .get_method_id(
            &widget_manager_class,
            "notifyAppWidgetViewDataChanged",
            "(I)V",
        )
        .map_err(|e| format!("Failed to get notify method: {e}"))?;

    let ids = jni::objects::JIntArray::from(ids_array);
    let len = env
        .get_array_length(&ids)
        .map_err(|e| format!("Failed to get array length: {e}"))?;

    for i in 0..len {
        let id = env
            .get_int_array_region(&ids, i as i32, 1)
            .map(|mut buf| buf.first().copied().unwrap_or(0))
            .unwrap_or(0);

        if id != 0 {
            let _ = env.call_method_unchecked(
                &widget_manager_obj,
                notify_method,
                jni::signature::ReturnType::Primitive(jni::signature::Primitive::Void),
                &[JValue::Int(id)],
            );
        }
    }

    Ok(())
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

/// Check if AppWidgetManager is available on this device.
///
/// On Android, checks if the AppWidgetManager class can be loaded.
/// On non-Android platforms, returns false.
#[allow(dead_code)]
pub fn is_widget_service_available() -> bool {
    #[cfg(target_os = "android")]
    {
        is_widget_service_available_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        false
    }
}

#[cfg(target_os = "android")]
fn is_widget_service_available_android() -> bool {
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    env.find_class("android/appwidget/AppWidgetManager").is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_widget_update_request_serialization() {
        let request = WidgetUpdateRequest {
            provider_name: "ContinuePlayingWidgetProvider".into(),
            widget_type: "continuePlaying".into(),
        };

        let json = serde_json::to_string(&request).expect("serialize");
        assert!(json.contains("providerName"));
        assert!(json.contains("widgetType"));

        let deserialized: WidgetUpdateRequest = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.provider_name, "ContinuePlayingWidgetProvider");
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_request_update_noop() {
        let request = WidgetUpdateRequest {
            provider_name: "TestProvider".into(),
            widget_type: "test".into(),
        };
        assert!(request_widget_update(&request).is_ok());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_widget_service_unavailable() {
        assert!(!is_widget_service_available());
    }
}
