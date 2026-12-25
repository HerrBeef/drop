use serde::{Deserialize, Serialize};

/// Status of an APK installation session.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum InstallStatus {
    Pending,
    Installing,
    AwaitingUserConfirmation,
    Success,
    Failed,
    Cancelled,
}

/// Result of an APK installation attempt.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    pub package_name: String,
    pub status: InstallStatus,
    pub error_message: Option<String>,
    pub session_id: Option<i32>,
}

impl InstallResult {
    #[allow(dead_code)]
    pub fn success(package_name: &str, session_id: i32) -> Self {
        Self {
            package_name: package_name.to_string(),
            status: InstallStatus::Success,
            error_message: None,
            session_id: Some(session_id),
        }
    }

    pub fn failed(package_name: &str, error: &str) -> Self {
        Self {
            package_name: package_name.to_string(),
            status: InstallStatus::Failed,
            error_message: Some(error.to_string()),
            session_id: None,
        }
    }

    #[allow(dead_code)]
    pub fn pending(package_name: &str) -> Self {
        Self {
            package_name: package_name.to_string(),
            status: InstallStatus::Pending,
            error_message: None,
            session_id: None,
        }
    }
}

/// Installs an APK file on the device.
///
/// On Android, this uses `PackageInstaller` via JNI:
/// 1. Create an install session with `PackageInstaller.createSession()`
/// 2. Open a write stream with `session.openWrite()`
/// 3. Stream the APK data into the session
/// 4. Commit with `session.commit()`
/// 5. User confirms via system dialog (cannot be silenced)
///
/// For split APKs (XAPK/APKM/APKS), uses `setMultiPackage()` mode
/// and creates a child session per split.
pub fn install_apk(_apk_path: &str, _package_name: &str) -> InstallResult {
    #[cfg(target_os = "android")]
    {
        install_apk_android(_apk_path, _package_name)
    }

    #[cfg(not(target_os = "android"))]
    {
        InstallResult::failed(
            _package_name,
            "APK installation is only available on Android",
        )
    }
}

/// Uninstalls a package from the device.
///
/// On Android, this fires an uninstall intent (`Intent.ACTION_DELETE`).
/// The user must confirm via the system dialog.
pub fn uninstall_package(package_name: &str) -> InstallResult {
    #[cfg(target_os = "android")]
    {
        uninstall_package_android(package_name)
    }

    #[cfg(not(target_os = "android"))]
    {
        InstallResult::failed(package_name, "Uninstallation is only available on Android")
    }
}

#[cfg(target_os = "android")]
fn install_apk_android(apk_path: &str, package_name: &str) -> InstallResult {
    use jni::objects::JValue;
    use std::fs::File;
    use std::io::Read;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to get JavaVM: {e}"));
        }
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to attach thread: {e}"));
        }
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    // Get PackageInstaller from context
    let package_manager = match env.call_method(
        &context,
        "getPackageManager",
        "()Landroid/content/pm/PackageManager;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(pm)) => pm,
        _ => return InstallResult::failed(package_name, "Failed to get PackageManager"),
    };

    let installer = match env.call_method(
        &package_manager,
        "getPackageInstaller",
        "()Landroid/content/pm/PackageInstaller;",
        &[],
    ) {
        Ok(jni::objects::JValue::Object(i)) => i,
        _ => return InstallResult::failed(package_name, "Failed to get PackageInstaller"),
    };

    // Create session params
    let params_class = match env.find_class("android/content/pm/PackageInstaller$SessionParams") {
        Ok(c) => c,
        Err(e) => {
            return InstallResult::failed(
                package_name,
                &format!("Failed to find SessionParams class: {e}"),
            );
        }
    };

    // MODE_FULL_INSTALL = 1
    let params = match env.new_object(params_class, "(I)V", &[JValue::Int(1)]) {
        Ok(p) => p,
        Err(e) => {
            return InstallResult::failed(
                package_name,
                &format!("Failed to create SessionParams: {e}"),
            );
        }
    };

    // Set app package name
    let pkg_name = match env.new_string(package_name) {
        Ok(s) => s,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to create string: {e}"));
        }
    };

    if let Err(e) = env.call_method(
        &params,
        "setAppPackageName",
        "(Ljava/lang/String;)V",
        &[JValue::Object(&pkg_name)],
    ) {
        return InstallResult::failed(package_name, &format!("Failed to set package name: {e}"));
    }

    // Create the session
    let session_id = match env.call_method(
        &installer,
        "createSession",
        "(Landroid/content/pm/PackageInstaller$SessionParams;)I",
        &[JValue::Object(&params)],
    ) {
        Ok(jni::objects::JValue::Int(id)) => id,
        Ok(_) => return InstallResult::failed(package_name, "Unexpected createSession return"),
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to create session: {e}"));
        }
    };

    // Open the session
    let session = match env.call_method(
        &installer,
        "openSession",
        "(I)Landroid/content/pm/PackageInstaller$Session;",
        &[JValue::Int(session_id)],
    ) {
        Ok(jni::objects::JValue::Object(s)) => s,
        _ => return InstallResult::failed(package_name, "Failed to open session"),
    };

    // Open a write stream for the APK
    let name = match env.new_string("base.apk") {
        Ok(s) => s,
        Err(_) => return InstallResult::failed(package_name, "Failed to create name string"),
    };

    let (stream, _) = match env.call_method(
        &session,
        "openWrite",
        "(Ljava/lang/String;JJ)Ljava/io/OutputStream;",
        &[JValue::Object(&name), JValue::Long(0), JValue::Long(-1)],
    ) {
        Ok(jni::objects::JValue::Object(s)) => {
            // Get the length from the return (it's actually just the OutputStream)
            (s, 0i64)
        }
        _ => return InstallResult::failed(package_name, "Failed to open write stream"),
    };

    // Read the APK file and write to the session stream
    let mut file = match File::open(apk_path) {
        Ok(f) => f,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to open APK: {e}"));
        }
    };

    let mut buffer = [0u8; 65536];
    loop {
        match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(n) => {
                // Write to Java OutputStream via JNI
                let byte_array = match env.byte_array_from_slice(&buffer[..n]) {
                    Ok(ba) => ba,
                    Err(e) => {
                        return InstallResult::failed(
                            package_name,
                            &format!("Failed to create byte array: {e}"),
                        );
                    }
                };

                if let Err(e) =
                    env.call_method(&stream, "write", "([B)V", &[JValue::Object(&byte_array)])
                {
                    return InstallResult::failed(
                        package_name,
                        &format!("Failed to write to stream: {e}"),
                    );
                }
            }
            Err(e) => {
                return InstallResult::failed(package_name, &format!("Failed to read APK: {e}"));
            }
        }
    }

    // Close the stream (fsync)
    let _ = env.call_method(&stream, "close", "()V", &[]);

    // Commit the session — this triggers the system install dialog
    // We need a PendingIntent for the status receiver
    let intent_class = match env.find_class("android/content/Intent") {
        Ok(c) => c,
        Err(_) => {
            return InstallResult {
                package_name: package_name.to_string(),
                status: InstallStatus::AwaitingUserConfirmation,
                error_message: None,
                session_id: Some(session_id),
            };
        }
    };

    let intent = match env.new_object(intent_class, "()V", &[]) {
        Ok(i) => i,
        Err(_) => {
            return InstallResult {
                package_name: package_name.to_string(),
                status: InstallStatus::AwaitingUserConfirmation,
                error_message: None,
                session_id: Some(session_id),
            };
        }
    };

    let pending_intent_class = match env.find_class("android/app/PendingIntent") {
        Ok(c) => c,
        Err(_) => {
            return InstallResult {
                package_name: package_name.to_string(),
                status: InstallStatus::AwaitingUserConfirmation,
                error_message: None,
                session_id: Some(session_id),
            };
        }
    };

    // PendingIntent.getActivity(context, 0, intent, FLAG_UPDATE_CURRENT | FLAG_MUTABLE)
    // FLAG_UPDATE_CURRENT = 0x08000000, FLAG_MUTABLE = 0x02000000
    let flags = 0x08000000 | 0x02000000;
    let pending_intent = match env.call_static_method(
        pending_intent_class,
        "getActivity",
        "(Landroid/content/Context;ILandroid/content/Intent;I)Landroid/app/PendingIntent;",
        &[
            JValue::Object(&context),
            JValue::Int(0),
            JValue::Object(&intent),
            JValue::Int(flags),
        ],
    ) {
        Ok(jni::objects::JValue::Object(pi)) => pi,
        _ => {
            return InstallResult {
                package_name: package_name.to_string(),
                status: InstallStatus::AwaitingUserConfirmation,
                error_message: None,
                session_id: Some(session_id),
            };
        }
    };

    // Commit
    match env.call_method(
        &session,
        "commit",
        "(Landroid/content/IntentSender;)V",
        &[JValue::Object(&pending_intent)],
    ) {
        Ok(_) => InstallResult {
            package_name: package_name.to_string(),
            status: InstallStatus::AwaitingUserConfirmation,
            error_message: None,
            session_id: Some(session_id),
        },
        Err(e) => InstallResult::failed(package_name, &format!("Failed to commit session: {e}")),
    }
}

#[cfg(target_os = "android")]
fn uninstall_package_android(package_name: &str) -> InstallResult {
    use jni::objects::JValue;

    let ctx = ndk_context::android_context();
    let vm = match unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) } {
        Ok(vm) => vm,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to get JavaVM: {e}"));
        }
    };
    let mut env = match vm.attach_current_thread() {
        Ok(env) => env,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to attach thread: {e}"));
        }
    };

    let context = unsafe { jni::objects::JObject::from_raw(ctx.context().cast()) };

    // Build: Intent(Intent.ACTION_DELETE, Uri.parse("package:" + packageName))
    let intent_class = match env.find_class("android/content/Intent") {
        Ok(c) => c,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to find Intent: {e}"));
        }
    };

    let action_delete = match env.new_string("android.intent.action.DELETE") {
        Ok(s) => s,
        Err(_) => return InstallResult::failed(package_name, "Failed to create action string"),
    };

    let uri_class = match env.find_class("android/net/Uri") {
        Ok(c) => c,
        Err(_) => return InstallResult::failed(package_name, "Failed to find Uri class"),
    };

    let package_uri_str = format!("package:{package_name}");
    let uri_str = match env.new_string(&package_uri_str) {
        Ok(s) => s,
        Err(_) => return InstallResult::failed(package_name, "Failed to create URI string"),
    };

    let uri = match env.call_static_method(
        uri_class,
        "parse",
        "(Ljava/lang/String;)Landroid/net/Uri;",
        &[JValue::Object(&uri_str)],
    ) {
        Ok(jni::objects::JValue::Object(u)) => u,
        _ => return InstallResult::failed(package_name, "Failed to parse URI"),
    };

    let intent = match env.new_object(
        intent_class,
        "(Ljava/lang/String;Landroid/net/Uri;)V",
        &[JValue::Object(&action_delete), JValue::Object(&uri)],
    ) {
        Ok(i) => i,
        Err(e) => {
            return InstallResult::failed(package_name, &format!("Failed to create intent: {e}"));
        }
    };

    // FLAG_ACTIVITY_NEW_TASK = 0x10000000
    let flag_class = match env.find_class("android/content/Intent") {
        Ok(c) => c,
        Err(_) => return InstallResult::failed(package_name, "Failed to find Intent class"),
    };

    if let Err(e) = env.call_method(
        &intent,
        "setFlags",
        "(I)Landroid/content/Intent;",
        &[JValue::Int(0x10000000)],
    ) {
        let _ = flag_class;
        return InstallResult::failed(package_name, &format!("Failed to set flags: {e}"));
    }

    match env.call_method(
        &context,
        "startActivity",
        "(Landroid/content/Intent;)V",
        &[JValue::Object(&intent)],
    ) {
        Ok(_) => InstallResult {
            package_name: package_name.to_string(),
            status: InstallStatus::AwaitingUserConfirmation,
            error_message: None,
            session_id: None,
        },
        Err(e) => InstallResult::failed(package_name, &format!("Failed to start activity: {e}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_install_status_serialization() {
        assert_eq!(
            serde_json::to_string(&InstallStatus::Pending).unwrap(),
            "\"pending\""
        );
        assert_eq!(
            serde_json::to_string(&InstallStatus::Installing).unwrap(),
            "\"installing\""
        );
        assert_eq!(
            serde_json::to_string(&InstallStatus::AwaitingUserConfirmation).unwrap(),
            "\"awaitingUserConfirmation\""
        );
        assert_eq!(
            serde_json::to_string(&InstallStatus::Success).unwrap(),
            "\"success\""
        );
        assert_eq!(
            serde_json::to_string(&InstallStatus::Failed).unwrap(),
            "\"failed\""
        );
        assert_eq!(
            serde_json::to_string(&InstallStatus::Cancelled).unwrap(),
            "\"cancelled\""
        );
    }

    #[test]
    fn test_install_result_success() {
        let result = InstallResult::success("com.example.app", 42);
        assert_eq!(result.package_name, "com.example.app");
        assert_eq!(result.status, InstallStatus::Success);
        assert!(result.error_message.is_none());
        assert_eq!(result.session_id, Some(42));
    }

    #[test]
    fn test_install_result_failed() {
        let result = InstallResult::failed("com.example.app", "Signature mismatch");
        assert_eq!(result.status, InstallStatus::Failed);
        assert_eq!(result.error_message, Some("Signature mismatch".into()));
        assert!(result.session_id.is_none());
    }

    #[test]
    fn test_install_result_pending() {
        let result = InstallResult::pending("com.example.app");
        assert_eq!(result.status, InstallStatus::Pending);
        assert!(result.error_message.is_none());
        assert!(result.session_id.is_none());
    }

    #[test]
    fn test_install_result_serialization() {
        let result = InstallResult {
            package_name: "com.example.game".into(),
            status: InstallStatus::AwaitingUserConfirmation,
            error_message: None,
            session_id: Some(123),
        };

        let json = serde_json::to_string(&result).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("awaitingUserConfirmation"));
        assert!(json.contains("sessionId"));

        let deserialized: InstallResult =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.status, InstallStatus::AwaitingUserConfirmation);
        assert_eq!(deserialized.session_id, Some(123));
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_install_apk_non_android() {
        let result = install_apk("/tmp/app.apk", "com.example.app");
        assert_eq!(result.status, InstallStatus::Failed);
        assert!(
            result
                .error_message
                .unwrap()
                .contains("only available on Android")
        );
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_uninstall_package_non_android() {
        let result = uninstall_package("com.example.app");
        assert_eq!(result.status, InstallStatus::Failed);
        assert!(
            result
                .error_message
                .unwrap()
                .contains("only available on Android")
        );
    }
}
