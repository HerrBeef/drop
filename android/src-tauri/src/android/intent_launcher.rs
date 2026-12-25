use serde::{Deserialize, Serialize};

/// Configuration for launching an Android app via intent.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchConfig {
    pub package_name: String,
    pub activity_name: Option<String>,
    pub intent_uri: Option<String>,
    pub extras: Vec<LaunchExtra>,
}

/// An extra value to pass with the launch intent.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchExtra {
    pub key: String,
    pub value: LaunchExtraValue,
}

/// Typed value for intent extras.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type", content = "value")]
pub enum LaunchExtraValue {
    String(String),
    Int(i32),
    Long(i64),
    Bool(bool),
}

/// Result of a launch attempt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub package_name: String,
    pub success: bool,
    pub error_message: Option<String>,
}

impl LaunchResult {
    #[allow(dead_code)]
    pub fn success(package_name: &str) -> Self {
        Self {
            package_name: package_name.to_string(),
            success: true,
            error_message: None,
        }
    }

    pub fn failed(package_name: &str, error: &str) -> Self {
        Self {
            package_name: package_name.to_string(),
            success: false,
            error_message: Some(error.to_string()),
        }
    }
}

/// Validates a launch configuration before attempting to launch.
pub fn validate_launch_config(config: &LaunchConfig) -> Result<(), String> {
    if config.package_name.is_empty() {
        return Err("Package name is required".into());
    }

    if !crate::android::apk_parser::is_valid_package_name(&config.package_name) {
        return Err(format!("Invalid package name: {}", config.package_name));
    }

    // Must have either an activity name or an intent URI
    if config.activity_name.is_none() && config.intent_uri.is_none() {
        // This is OK — we can use getLaunchIntentForPackage as fallback
    }

    Ok(())
}

/// Builds an intent URI string from a launch configuration.
///
/// Format: `intent:#Intent;package=<pkg>;component=<pkg>/<activity>;end`
#[allow(dead_code)]
pub fn build_intent_uri(config: &LaunchConfig) -> String {
    if let Some(uri) = &config.intent_uri {
        return uri.clone();
    }

    let mut parts = vec!["intent:#Intent".to_string()];

    parts.push(format!("package={}", config.package_name));

    if let Some(activity) = &config.activity_name {
        let component = if activity.starts_with('.') {
            format!("{}/{}", config.package_name, activity)
        } else if activity.contains('/') {
            activity.clone()
        } else {
            format!("{}/{}", config.package_name, activity)
        };
        parts.push(format!("component={component}"));
    }

    for extra in &config.extras {
        let value_str = match &extra.value {
            LaunchExtraValue::String(s) => format!("S.{}={}", extra.key, s),
            LaunchExtraValue::Int(i) => format!("i.{}={}", extra.key, i),
            LaunchExtraValue::Long(l) => format!("l.{}={}", extra.key, l),
            LaunchExtraValue::Bool(b) => format!("b.{}={}", extra.key, b),
        };
        parts.push(value_str);
    }

    parts.push("end".to_string());
    parts.join(";")
}

/// Launches an Android app via intent.
///
/// On Android, this uses one of three strategies (in order):
/// 1. `Intent.parseUri()` if `intent_uri` is set
/// 2. Explicit component intent if `activity_name` is set
/// 3. `PackageManager.getLaunchIntentForPackage()` as fallback
pub fn launch_app(config: &LaunchConfig) -> LaunchResult {
    if let Err(e) = validate_launch_config(config) {
        return LaunchResult::failed(&config.package_name, &e);
    }

    #[cfg(target_os = "android")]
    {
        launch_app_android(config)
    }

    #[cfg(not(target_os = "android"))]
    {
        LaunchResult::failed(
            &config.package_name,
            "App launching is only available on Android",
        )
    }
}

#[cfg(target_os = "android")]
fn launch_app_android(config: &LaunchConfig) -> LaunchResult {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to get JavaVM: {e}"),
            );
        }
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to attach thread: {e}"),
            );
        }
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    // Strategy 1: Parse intent URI if provided
    if config.intent_uri.is_some() {
        return launch_via_intent_uri(&mut env, &context, config);
    }

    // Strategy 2: Explicit component intent
    if config.activity_name.is_some() {
        return launch_via_component(&mut env, &context, config);
    }

    // Strategy 3: getLaunchIntentForPackage fallback
    launch_via_package_manager(&mut env, &context, config)
}

#[cfg(target_os = "android")]
fn launch_via_intent_uri(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    config: &LaunchConfig,
) -> LaunchResult {
    use jni::objects::JValue;

    let uri_str = config.intent_uri.as_ref().unwrap();

    let intent_class = match env.find_class("android/content/Intent") {
        Ok(c) => c,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to find Intent class: {e}"),
            );
        }
    };

    let uri_string = match env.new_string(uri_str) {
        Ok(s) => s,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to create URI string: {e}"),
            );
        }
    };

    // Intent.parseUri(uri, Intent.URI_INTENT_SCHEME = 1)
    let intent = match env.call_static_method(
        intent_class,
        "parseUri",
        "(Ljava/lang/String;I)Landroid/content/Intent;",
        &[JValue::Object(&uri_string), JValue::Int(1)],
    ) {
        Ok(jni::objects::JValue::Object(i)) => i,
        Ok(_) => {
            return LaunchResult::failed(&config.package_name, "parseUri returned non-object");
        }
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to parse intent URI: {e}"),
            );
        }
    };

    start_activity(env, context, &intent, &config.package_name)
}

#[cfg(target_os = "android")]
fn launch_via_component(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    config: &LaunchConfig,
) -> LaunchResult {
    use jni::objects::JValue;

    let intent_class = match env.find_class("android/content/Intent") {
        Ok(c) => c,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to find Intent class: {e}"),
            );
        }
    };

    let intent = match env.new_object(intent_class, "()V", &[]) {
        Ok(i) => i,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to create Intent: {e}"),
            );
        }
    };

    // Set component
    let component_class = match env.find_class("android/content/ComponentName") {
        Ok(c) => c,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to find ComponentName: {e}"),
            );
        }
    };

    let pkg_str = match env.new_string(&config.package_name) {
        Ok(s) => s,
        Err(_) => {
            return LaunchResult::failed(&config.package_name, "Failed to create package string");
        }
    };

    let activity = config.activity_name.as_ref().unwrap();
    let activity_str = match env.new_string(activity) {
        Ok(s) => s,
        Err(_) => {
            return LaunchResult::failed(&config.package_name, "Failed to create activity string");
        }
    };

    let component = match env.new_object(
        component_class,
        "(Ljava/lang/String;Ljava/lang/String;)V",
        &[JValue::Object(&pkg_str), JValue::Object(&activity_str)],
    ) {
        Ok(c) => c,
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to create ComponentName: {e}"),
            );
        }
    };

    if let Err(e) = env.call_method(
        &intent,
        "setComponent",
        "(Landroid/content/ComponentName;)Landroid/content/Intent;",
        &[JValue::Object(&component)],
    ) {
        return LaunchResult::failed(
            &config.package_name,
            &format!("Failed to set component: {e}"),
        );
    }

    // Add FLAG_ACTIVITY_NEW_TASK (0x10000000)
    let _ = env.call_method(
        &intent,
        "setFlags",
        "(I)Landroid/content/Intent;",
        &[JValue::Int(0x10000000)],
    );

    // Add extras
    for extra in &config.extras {
        add_extra(env, &intent, extra);
    }

    start_activity(env, context, &intent, &config.package_name)
}

#[cfg(target_os = "android")]
fn launch_via_package_manager(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    config: &LaunchConfig,
) -> LaunchResult {
    use jni::objects::JValue;

    let package_manager = match env.call_method(
        context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(pm)) => pm,
        _ => {
            return LaunchResult::failed(&config.package_name, "Failed to get PackageManager");
        }
    };

    let pkg_str = match env.new_string(&config.package_name) {
        Ok(s) => s,
        Err(_) => {
            return LaunchResult::failed(&config.package_name, "Failed to create package string");
        }
    };

    let intent = match env.call_method(
        &package_manager,
        "getLaunchIntentForPackage",
        "(Ljava/lang/String;)Landroid/content/Intent;",
        &[JValue::Object(&pkg_str)],
    ) {
        Ok(jni::objects::JValue::Object(i)) => i,
        Ok(jni::objects::JValue::Null) | Ok(_) => {
            return LaunchResult::failed(
                &config.package_name,
                "No launch intent found — app may not have a launcher activity",
            );
        }
        Err(e) => {
            return LaunchResult::failed(
                &config.package_name,
                &format!("Failed to get launch intent: {e}"),
            );
        }
    };

    // Add extras
    for extra in &config.extras {
        add_extra(env, &intent, extra);
    }

    start_activity(env, context, &intent, &config.package_name)
}

#[cfg(target_os = "android")]
fn add_extra(env: &mut jni::JniEnv, intent: &jni::objects::JObject, extra: &LaunchExtra) {
    use jni::objects::JValue;

    let key = match env.new_string(&extra.key) {
        Ok(k) => k,
        Err(_) => return,
    };

    match &extra.value {
        LaunchExtraValue::String(s) => {
            if let Ok(val) = env.new_string(s) {
                let _ = env.call_method(
                    intent,
                    "putExtra",
                    "(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;",
                    &[JValue::Object(&key), JValue::Object(&val)],
                );
            }
        }
        LaunchExtraValue::Int(i) => {
            let _ = env.call_method(
                intent,
                "putExtra",
                "(Ljava/lang/String;I)Landroid/content/Intent;",
                &[JValue::Object(&key), JValue::Int(*i)],
            );
        }
        LaunchExtraValue::Long(l) => {
            let _ = env.call_method(
                intent,
                "putExtra",
                "(Ljava/lang/String;J)Landroid/content/Intent;",
                &[JValue::Object(&key), JValue::Long(*l)],
            );
        }
        LaunchExtraValue::Bool(b) => {
            let _ = env.call_method(
                intent,
                "putExtra",
                "(Ljava/lang/String;Z)Landroid/content/Intent;",
                &[JValue::Object(&key), JValue::Bool(*b as u8)],
            );
        }
    }
}

#[cfg(target_os = "android")]
fn start_activity(
    env: &mut jni::JniEnv,
    context: &jni::objects::JObject,
    intent: &jni::objects::JObject,
    package_name: &str,
) -> LaunchResult {
    use jni::objects::JValue;

    match env.call_method(
        context,
        "startActivity",
        "(Landroid/content/Intent;)V",
        &[JValue::Object(intent)],
    ) {
        Ok(_) => LaunchResult::success(package_name),
        Err(e) => LaunchResult::failed(package_name, &format!("Failed to start activity: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_launch_config_default() {
        let config = LaunchConfig::default();
        assert!(config.package_name.is_empty());
        assert!(config.activity_name.is_none());
        assert!(config.intent_uri.is_none());
        assert!(config.extras.is_empty());
    }

    #[test]
    fn test_validate_launch_config_valid() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };
        assert!(validate_launch_config(&config).is_ok());
    }

    #[test]
    fn test_validate_launch_config_empty_package() {
        let config = LaunchConfig::default();
        assert!(validate_launch_config(&config).is_err());
    }

    #[test]
    fn test_validate_launch_config_invalid_package() {
        let config = LaunchConfig {
            package_name: "invalid".into(),
            activity_name: None,
            intent_uri: None,
            extras: vec![],
        };
        assert!(validate_launch_config(&config).is_err());
    }

    #[test]
    fn test_build_intent_uri_with_custom_uri() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: None,
            intent_uri: Some("myapp://open".into()),
            extras: vec![],
        };
        assert_eq!(build_intent_uri(&config), "myapp://open");
    }

    #[test]
    fn test_build_intent_uri_package_only() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: None,
            intent_uri: None,
            extras: vec![],
        };
        let uri = build_intent_uri(&config);
        assert!(uri.starts_with("intent:#Intent;"));
        assert!(uri.contains("package=com.example.app"));
        assert!(uri.ends_with(";end"));
    }

    #[test]
    fn test_build_intent_uri_with_activity() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };
        let uri = build_intent_uri(&config);
        assert!(uri.contains("component=com.example.app/.MainActivity"));
    }

    #[test]
    fn test_build_intent_uri_with_full_activity() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: Some("com.example.app.MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };
        let uri = build_intent_uri(&config);
        assert!(uri.contains("component=com.example.app/com.example.app.MainActivity"));
    }

    #[test]
    fn test_build_intent_uri_with_extras() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![
                LaunchExtra {
                    key: "level".into(),
                    value: LaunchExtraValue::Int(5),
                },
                LaunchExtra {
                    key: "mode".into(),
                    value: LaunchExtraValue::String("hard".into()),
                },
                LaunchExtra {
                    key: "debug".into(),
                    value: LaunchExtraValue::Bool(true),
                },
            ],
        };
        let uri = build_intent_uri(&config);
        assert!(uri.contains("i.level=5"));
        assert!(uri.contains("S.mode=hard"));
        assert!(uri.contains("b.debug=true"));
    }

    #[test]
    fn test_launch_result_success() {
        let result = LaunchResult::success("com.example.app");
        assert!(result.success);
        assert!(result.error_message.is_none());
    }

    #[test]
    fn test_launch_result_failed() {
        let result = LaunchResult::failed("com.example.app", "Activity not found");
        assert!(!result.success);
        assert_eq!(result.error_message, Some("Activity not found".into()));
    }

    #[test]
    fn test_launch_config_serialization() {
        let config = LaunchConfig {
            package_name: "com.example.game".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![LaunchExtra {
                key: "save_slot".into(),
                value: LaunchExtraValue::Int(1),
            }],
        };

        let json = serde_json::to_string(&config).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("activityName"));
        assert!(json.contains("extras"));

        let deserialized: LaunchConfig =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
        assert_eq!(deserialized.extras.len(), 1);
    }

    #[test]
    fn test_launch_result_serialization() {
        let result = LaunchResult {
            package_name: "com.example.app".into(),
            success: true,
            error_message: None,
        };

        let json = serde_json::to_string(&result).expect("Failed to serialize");
        assert!(json.contains("\"success\":true"));
        assert!(json.contains("packageName"));
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_launch_app_non_android() {
        let config = LaunchConfig {
            package_name: "com.example.app".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };
        let result = launch_app(&config);
        assert!(!result.success);
        assert!(
            result
                .error_message
                .unwrap()
                .contains("only available on Android")
        );
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_launch_app_invalid_config() {
        let config = LaunchConfig::default();
        let result = launch_app(&config);
        assert!(!result.success);
        assert!(
            result
                .error_message
                .unwrap()
                .contains("Package name is required")
        );
    }
}
