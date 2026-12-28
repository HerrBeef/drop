use serde::{Deserialize, Serialize};

/// Result of displaying a system notification.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NotificationResult {
    pub success: bool,
    pub error: Option<String>,
}

impl NotificationResult {
    pub fn ok() -> Self {
        Self {
            success: true,
            error: None,
        }
    }

    pub fn failed(error: &str) -> Self {
        Self {
            success: false,
            error: Some(error.to_string()),
        }
    }
}

/// Displays a system notification on Android via JNI.
///
/// Creates a notification channel (required for Android 8.0+) and posts
/// the notification using NotificationManager.
pub fn show_notification(
    channel_id: &str,
    channel_name: &str,
    title: &str,
    body: &str,
    notification_id: i32,
) -> NotificationResult {
    #[cfg(target_os = "android")]
    {
        show_notification_android(channel_id, channel_name, title, body, notification_id)
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (channel_id, channel_name, title, body, notification_id);
        NotificationResult::failed("Notifications are only available on Android")
    }
}

/// Dismisses a system notification by ID.
pub fn dismiss_notification(notification_id: i32) -> NotificationResult {
    #[cfg(target_os = "android")]
    {
        dismiss_notification_android(notification_id)
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = notification_id;
        NotificationResult::failed("Notifications are only available on Android")
    }
}

#[cfg(target_os = "android")]
fn show_notification_android(
    channel_id: &str,
    channel_name: &str,
    title: &str,
    body: &str,
    notification_id: i32,
) -> NotificationResult {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to get JavaVM: {e}"));
        }
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to attach thread: {e}"));
        }
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    // Get the NotificationManager system service
    let notification_service = match env.new_string("notification") {
        Ok(s) => s,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create string: {e}"));
        }
    };

    let notification_manager = match env.call_method(
        &context,
        "getSystemService",
        "(Ljava/lang/String;)Ljava/lang/Object;",
        &[JValue::Object(&notification_service)],
    ) {
        Ok(jni::objects::JValue::Object(nm)) => nm,
        _ => return NotificationResult::failed("Failed to get NotificationManager"),
    };

    // Create notification channel (required for Android 8.0+, API 26+)
    // IMPORTANCE_DEFAULT = 3
    if let Err(e) = create_notification_channel(
        &mut env,
        &notification_manager,
        &context,
        channel_id,
        channel_name,
    ) {
        return NotificationResult::failed(&format!("Failed to create channel: {e}"));
    }

    // Build the notification using Notification.Builder
    let builder_class = match env.find_class("android/app/Notification$Builder") {
        Ok(c) => c,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to find Builder class: {e}"));
        }
    };

    let channel_id_str = match env.new_string(channel_id) {
        Ok(s) => s,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create channel id string: {e}"));
        }
    };

    let builder = match env.new_object(
        builder_class,
        "(Landroid/content/Context;Ljava/lang/String;)V",
        &[JValue::Object(&context), JValue::Object(&channel_id_str)],
    ) {
        Ok(b) => b,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create Builder: {e}"));
        }
    };

    // Set title
    let title_str = match env.new_string(title) {
        Ok(s) => s,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create title string: {e}"));
        }
    };
    if let Err(e) = env.call_method(
        &builder,
        "setContentTitle",
        "(Ljava/lang/CharSequence;)Landroid/app/Notification$Builder;",
        &[JValue::Object(&title_str)],
    ) {
        return NotificationResult::failed(&format!("Failed to set title: {e}"));
    }

    // Set body text
    let body_str = match env.new_string(body) {
        Ok(s) => s,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create body string: {e}"));
        }
    };
    if let Err(e) = env.call_method(
        &builder,
        "setContentText",
        "(Ljava/lang/CharSequence;)Landroid/app/Notification$Builder;",
        &[JValue::Object(&body_str)],
    ) {
        return NotificationResult::failed(&format!("Failed to set body: {e}"));
    }

    // Set small icon (required) — use the app's default icon
    // android.R.drawable.ic_dialog_info = 17301659
    if let Err(e) = env.call_method(
        &builder,
        "setSmallIcon",
        "(I)Landroid/app/Notification$Builder;",
        &[JValue::Int(17301659)],
    ) {
        return NotificationResult::failed(&format!("Failed to set icon: {e}"));
    }

    // Set auto-cancel (dismiss on tap)
    if let Err(e) = env.call_method(
        &builder,
        "setAutoCancel",
        "(Z)Landroid/app/Notification$Builder;",
        &[JValue::Bool(1)],
    ) {
        return NotificationResult::failed(&format!("Failed to set auto-cancel: {e}"));
    }

    // Build the notification
    let notification = match env.call_method(
        &builder,
        "build",
        "()Landroid/app/Notification;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(n)) => n,
        _ => return NotificationResult::failed("Failed to build notification"),
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to build: {e}"));
        }
    };

    // Post the notification
    if let Err(e) = env.call_method(
        &notification_manager,
        "notify",
        "(ILandroid/app/Notification;)V",
        &[JValue::Int(notification_id), JValue::Object(&notification)],
    ) {
        return NotificationResult::failed(&format!("Failed to post notification: {e}"));
    }

    NotificationResult::ok()
}

#[cfg(target_os = "android")]
fn create_notification_channel(
    env: &mut jni::JniEnv,
    notification_manager: &jni::objects::JObject,
    context: &jni::objects::JObject,
    channel_id: &str,
    channel_name: &str,
) -> Result<(), String> {
    use jni::objects::JValue;

    // Check if we're on Android 8.0+ (API 26+) where channels are required
    let sdk_int = get_sdk_int(env)?;
    if sdk_int < 26 {
        return Ok(());
    }

    let channel_class = env
        .find_class("android/app/NotificationChannel")
        .map_err(|e| format!("Failed to find NotificationChannel class: {e}"))?;

    let channel_id_str = env
        .new_string(channel_id)
        .map_err(|e| format!("Failed to create channel id: {e}"))?;
    let channel_name_str = env
        .new_string(channel_name)
        .map_err(|e| format!("Failed to create channel name: {e}"))?;

    // IMPORTANCE_DEFAULT = 3
    let channel = env
        .new_object(
            channel_class,
            "(Ljava/lang/String;Ljava/lang/CharSequence;I)V",
            &[
                JValue::Object(&channel_id_str),
                JValue::Object(&channel_name_str),
                JValue::Int(3),
            ],
        )
        .map_err(|e| format!("Failed to create NotificationChannel: {e}"))?;

    env.call_method(
        notification_manager,
        "createNotificationChannel",
        "(Landroid/app/NotificationChannel;)V",
        &[JValue::Object(&channel)],
    )
    .map_err(|e| format!("Failed to register channel: {e}"))?;

    let _ = context;
    Ok(())
}

#[cfg(target_os = "android")]
fn get_sdk_int(env: &mut jni::JniEnv) -> Result<i32, String> {
    let version_class = env
        .find_class("android/os/Build$VERSION")
        .map_err(|e| format!("Failed to find Build.VERSION: {e}"))?;

    match env.get_static_field(version_class, "SDK_INT", "I") {
        Ok(jni::objects::JValue::Int(sdk)) => Ok(sdk),
        _ => Err("Failed to get SDK_INT".to_string()),
        Err(e) => Err(format!("Failed to get SDK_INT: {e}")),
    }
}

#[cfg(target_os = "android")]
fn dismiss_notification_android(notification_id: i32) -> NotificationResult {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to get JavaVM: {e}"));
        }
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to attach thread: {e}"));
        }
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    let notification_service = match env.new_string("notification") {
        Ok(s) => s,
        Err(e) => {
            return NotificationResult::failed(&format!("Failed to create string: {e}"));
        }
    };

    let notification_manager = match env.call_method(
        &context,
        "getSystemService",
        "(Ljava/lang/String;)Ljava/lang/Object;",
        &[JValue::Object(&notification_service)],
    ) {
        Ok(jni::objects::JValue::Object(nm)) => nm,
        _ => return NotificationResult::failed("Failed to get NotificationManager"),
    };

    if let Err(e) = env.call_method(
        &notification_manager,
        "cancel",
        "(I)V",
        &[JValue::Int(notification_id)],
    ) {
        return NotificationResult::failed(&format!("Failed to cancel notification: {e}"));
    }

    NotificationResult::ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_notification_result_ok() {
        let result = NotificationResult::ok();
        assert!(result.success);
        assert!(result.error.is_none());
    }

    #[test]
    fn test_notification_result_failed() {
        let result = NotificationResult::failed("test error");
        assert!(!result.success);
        assert_eq!(result.error, Some("test error".to_string()));
    }

    #[test]
    fn test_show_notification_non_android() {
        let result = show_notification("test", "Test", "Title", "Body", 1);
        #[cfg(not(target_os = "android"))]
        {
            assert!(!result.success);
            assert!(result.error.is_some());
        }
    }

    #[test]
    fn test_dismiss_notification_non_android() {
        let result = dismiss_notification(1);
        #[cfg(not(target_os = "android"))]
        {
            assert!(!result.success);
        }
    }
}
