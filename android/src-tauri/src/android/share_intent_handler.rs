use serde::{Deserialize, Serialize};

/// Result of extracting a shared file from an Android intent.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareIntentResult {
    /// Whether a share intent was detected
    pub has_share: bool,
    /// The file name (if available)
    pub file_name: Option<String>,
    /// The MIME type from the intent
    pub mime_type: Option<String>,
    /// The content URI or file path
    pub uri: Option<String>,
    /// File size in bytes (if available)
    pub file_size: Option<u64>,
    /// Error message if extraction failed
    pub error: Option<String>,
}

/// Extract shared file information from the current Android intent.
///
/// On Android, this reads the intent extras via JNI for ACTION_SEND intents.
/// On non-Android platforms (for testing), returns an empty result.
pub fn get_share_intent_info() -> ShareIntentResult {
    #[cfg(target_os = "android")]
    {
        get_share_intent_info_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        ShareIntentResult {
            has_share: false,
            error: Some("Not running on Android".into()),
            ..Default::default()
        }
    }
}

#[cfg(target_os = "android")]
fn get_share_intent_info_android() -> ShareIntentResult {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let activity = ctx.activity();
    let activity_obj = unsafe { jni::objects::JObject::from_raw(activity.cast()) };

    // Get the intent
    let intent = match env.call_method(
        &activity_obj,
        "getIntent",
        "()Landroid/content/Intent;",
        &[],
    ) {
        Ok(JValue::Object(obj)) => obj,
        _ => {
            return ShareIntentResult {
                has_share: false,
                error: Some("Failed to get intent".into()),
                ..Default::default()
            };
        }
    };

    // Check the action
    let action = match env.call_method(&intent, "getAction", "()Ljava/lang/String;", &[]) {
        Ok(JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            env.get_string(&jstring)
                .map(|s| s.into())
                .unwrap_or_default()
        }
        _ => return ShareIntentResult::default(),
    };

    let action_str: String = action;
    if action_str != "android.intent.action.SEND" {
        return ShareIntentResult::default();
    }

    // Get the MIME type
    let mime_type = match env.call_method(&intent, "getType", "()Ljava/lang/String;", &[]) {
        Ok(JValue::Object(obj)) => {
            if obj.is_null() {
                None
            } else {
                let jstring = jni::objects::JString::from(obj);
                env.get_string(&jstring).ok().map(|s| s.into())
            }
        }
        _ => None,
    };

    let mime_type_str: Option<String> = mime_type;

    // Get the stream extra (EXTRA_STREAM)
    let stream_uri = get_parcelable_extra(&mut env, &intent, "android.intent.extra.STREAM");

    // Get the text extra (EXTRA_TEXT) as fallback
    let text_extra = get_string_extra(&mut env, &intent, "android.intent.extra.TEXT");

    // Determine the URI
    let uri = stream_uri.or(text_extra);

    // Try to get file name from the URI
    let file_name = uri.as_ref().and_then(|u| extract_file_name(&mut env, u));

    ShareIntentResult {
        has_share: uri.is_some(),
        file_name,
        mime_type: mime_type_str,
        uri,
        file_size: None,
        error: None,
    }
}

#[cfg(target_os = "android")]
fn get_parcelable_extra(
    env: &mut jni::JniEnv,
    intent: &jni::objects::JObject,
    name: &str,
) -> Option<String> {
    use jni::objects::JValue;

    let name_jstr = env.new_string(name).ok()?;
    let result = env
        .call_method(
            intent,
            "getParcelableExtra",
            "(Ljava/lang/String;)Landroid/os/Parcelable;",
            &[JValue::Object(&name_jstr.into())],
        )
        .ok()?;

    if let JValue::Object(obj) = result {
        if obj.is_null() {
            return None;
        }
        // Call toString() on the Parcelable (Uri)
        let str_result = env
            .call_method(&obj, "toString", "()Ljava/lang/String;", &[])
            .ok()?;
        if let JValue::Object(str_obj) = str_result {
            let jstring = jni::objects::JString::from(str_obj);
            return env.get_string(&jstring).ok().map(|s| s.into());
        }
    }
    None
}

#[cfg(target_os = "android")]
fn get_string_extra(
    env: &mut jni::JniEnv,
    intent: &jni::objects::JObject,
    name: &str,
) -> Option<String> {
    use jni::objects::JValue;

    let name_jstr = env.new_string(name).ok()?;
    let result = env
        .call_method(
            intent,
            "getStringExtra",
            "(Ljava/lang/String;)Ljava/lang/String;",
            &[JValue::Object(&name_jstr.into())],
        )
        .ok()?;

    if let JValue::Object(obj) = result {
        if obj.is_null() {
            return None;
        }
        let jstring = jni::objects::JString::from(obj);
        return env.get_string(&jstring).ok().map(|s| s.into());
    }
    None
}

#[cfg(target_os = "android")]
fn extract_file_name(env: &mut jni::JniEnv, uri: &str) -> Option<String> {
    // Simple extraction: take the last path segment
    let uri = uri.rsplit('/').next()?;
    let name = uri.split('?').next().unwrap_or(uri);
    if name.is_empty() {
        None
    } else {
        Some(name.to_string())
    }
}

/// Check if the app was launched via a share intent.
///
/// On Android, checks if the intent action is ACTION_SEND.
/// On non-Android platforms, always returns false.
pub fn was_launched_from_share() -> bool {
    #[cfg(target_os = "android")]
    {
        was_launched_from_share_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        false
    }
}

#[cfg(target_os = "android")]
fn was_launched_from_share_android() -> bool {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    let activity = ctx.activity();
    let activity_obj = unsafe { jni::objects::JObject::from_raw(activity.cast()) };

    let intent = match env.call_method(
        &activity_obj,
        "getIntent",
        "()Landroid/content/Intent;",
        &[],
    ) {
        Ok(JValue::Object(obj)) => obj,
        _ => return false,
    };

    let action = match env.call_method(&intent, "getAction", "()Ljava/lang/String;", &[]) {
        Ok(JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            env.get_string(&jstring)
                .map(|s| s.into())
                .unwrap_or_default()
        }
        _ => return false,
    };

    let action_str: String = action;
    action_str == "android.intent.action.SEND"
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_share_intent_result_default() {
        let result = ShareIntentResult::default();
        assert!(!result.has_share);
        assert!(result.file_name.is_none());
        assert!(result.mime_type.is_none());
        assert!(result.uri.is_none());
    }

    #[test]
    fn test_share_intent_result_serialization() {
        let result = ShareIntentResult {
            has_share: true,
            file_name: Some("app.apk".into()),
            mime_type: Some("application/vnd.android.package-archive".into()),
            uri: Some("content://media/external/app.apk".into()),
            file_size: Some(1024000),
            error: None,
        };

        let json = serde_json::to_string(&result).expect("serialize");
        assert!(json.contains("\"hasShare\":true"));
        assert!(json.contains("app.apk"));
        assert!(json.contains("mimeType"));

        let deserialized: ShareIntentResult = serde_json::from_str(&json).expect("deserialize");
        assert!(deserialized.has_share);
        assert_eq!(deserialized.file_name.as_deref(), Some("app.apk"));
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_returns_no_share() {
        let result = get_share_intent_info();
        assert!(!result.has_share);
        assert!(result.error.is_some());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_not_from_share() {
        assert!(!was_launched_from_share());
    }
}
