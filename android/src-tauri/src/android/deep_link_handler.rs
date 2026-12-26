use serde::{Deserialize, Serialize};

/// Result of handling a deep link intent on Android.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeepLinkIntentResult {
    /// The raw URL from the intent data
    pub url: String,
    /// Whether the URL was successfully extracted
    pub success: bool,
    /// Error message if extraction failed
    pub error: Option<String>,
}

/// Extract the deep link URL from the current Android intent.
///
/// On Android, this reads the intent data URI via JNI.
/// On non-Android platforms (for testing), returns an empty result.
pub fn get_intent_data_url() -> DeepLinkIntentResult {
    #[cfg(target_os = "android")]
    {
        get_intent_data_url_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        DeepLinkIntentResult {
            url: String::new(),
            success: false,
            error: Some("Not running on Android".into()),
        }
    }
}

#[cfg(target_os = "android")]
fn get_intent_data_url_android() -> DeepLinkIntentResult {
    use jni::JniEnv;
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.expect("Failed to get JavaVM");
    let mut env = vm.attach_current_thread().expect("Failed to attach thread");

    // Get the current activity
    let activity = ctx.activity();
    let activity_obj = unsafe { jni::objects::JObject::from_raw(activity.cast()) };

    // Call getIntent() on the activity
    let intent = match env.call_method(
        &activity_obj,
        "getIntent",
        "()Landroid/content/Intent;",
        &[],
    ) {
        Ok(JValue::Object(obj)) => obj,
        Ok(_) => {
            return DeepLinkIntentResult {
                url: String::new(),
                success: false,
                error: Some("getIntent returned non-object".into()),
            };
        }
        Err(e) => {
            return DeepLinkIntentResult {
                url: String::new(),
                success: false,
                error: Some(format!("Failed to call getIntent: {e}")),
            };
        }
    };

    // Call getData() on the intent
    let data = match env.call_method(&intent, "getData", "()Landroid/net/Uri;", &[]) {
        Ok(JValue::Object(obj)) => obj,
        Ok(_) => {
            return DeepLinkIntentResult {
                url: String::new(),
                success: false,
                error: Some("Intent has no data URI".into()),
            };
        }
        Err(e) => {
            return DeepLinkIntentResult {
                url: String::new(),
                success: false,
                error: Some(format!("Failed to call getData: {e}")),
            };
        }
    };

    // Check if data is null
    if data.is_null() {
        return DeepLinkIntentResult {
            url: String::new(),
            success: false,
            error: Some("Intent data is null".into()),
        };
    }

    // Call toString() on the Uri to get the URL
    match env.call_method(&data, "toString", "()Ljava/lang/String;", &[]) {
        Ok(JValue::Object(obj)) => {
            let jstring = jni::objects::JString::from(obj);
            match env.get_string(&jstring) {
                Ok(s) => {
                    let url: String = s.into();
                    DeepLinkIntentResult {
                        success: !url.is_empty(),
                        url,
                        error: None,
                    }
                }
                Err(e) => DeepLinkIntentResult {
                    url: String::new(),
                    success: false,
                    error: Some(format!("Failed to convert Uri to string: {e}")),
                },
            }
        }
        Ok(_) => DeepLinkIntentResult {
            url: String::new(),
            success: false,
            error: Some("toString returned non-object".into()),
        },
        Err(e) => DeepLinkIntentResult {
            url: String::new(),
            success: false,
            error: Some(format!("Failed to call toString on Uri: {e}")),
        },
    }
}

/// Check if the app was launched via a deep link intent.
///
/// On Android, checks if the intent action is VIEW and has data.
/// On non-Android platforms, always returns false.
pub fn was_launched_from_deep_link() -> bool {
    #[cfg(target_os = "android")]
    {
        was_launched_from_deep_link_android()
    }

    #[cfg(not(target_os = "android"))]
    {
        false
    }
}

#[cfg(target_os = "android")]
fn was_launched_from_deep_link_android() -> bool {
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

    // Check the action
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
    if action_str != "android.intent.action.VIEW" {
        return false;
    }

    // Check if there's data
    let data = match env.call_method(&intent, "getData", "()Landroid/net/Uri;", &[]) {
        Ok(JValue::Object(obj)) => obj,
        _ => return false,
    };

    !data.is_null()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_intent_result_serialization() {
        let result = DeepLinkIntentResult {
            url: "headwater://game/123".into(),
            success: true,
            error: None,
        };
        let json = serde_json::to_string(&result).expect("serialize");
        assert!(json.contains("headwater://game/123"));
        assert!(json.contains("\"success\":true"));

        let deserialized: DeepLinkIntentResult = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.url, "headwater://game/123");
        assert!(deserialized.success);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_returns_error() {
        let result = get_intent_data_url();
        assert!(!result.success);
        assert!(result.error.is_some());
        assert!(result.url.is_empty());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_non_android_not_from_deep_link() {
        assert!(!was_launched_from_deep_link());
    }
}
