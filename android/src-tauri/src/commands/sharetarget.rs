use tauri::State;

use crate::android::share_intent_handler::{
    ShareIntentResult, get_share_intent_info, was_launched_from_share,
};
use crate::share_target_manager::{
    ShareTargetManager, SharedApk, detect_file_type, is_supported_mime_type,
};

/// Managed share target manager state.
pub struct ManagedShareTargetManager(pub std::sync::Mutex<ShareTargetManager>);

/// List all pending (actionable) shared APKs.
#[tauri::command]
pub fn share_target_list_pending(
    manager: State<ManagedShareTargetManager>,
) -> Result<Vec<SharedApk>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.list_pending())
}

/// List all shared APKs (including terminal states).
#[tauri::command]
pub fn share_target_list(
    manager: State<ManagedShareTargetManager>,
) -> Result<Vec<SharedApk>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.list())
}

/// Get a specific shared APK by ID.
#[tauri::command]
pub fn share_target_get(
    manager: State<ManagedShareTargetManager>,
    id: String,
) -> Result<Option<SharedApk>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.get(&id).cloned())
}

/// Get the count of pending shared APKs.
#[tauri::command]
pub fn share_target_pending_count(
    manager: State<ManagedShareTargetManager>,
) -> Result<usize, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.pending_count())
}

/// Get the total count of all shared APKs.
#[tauri::command]
pub fn share_target_count(manager: State<ManagedShareTargetManager>) -> Result<usize, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.count())
}

/// Add a shared APK manually (e.g., from frontend file picker).
#[tauri::command]
pub fn share_target_add(
    manager: State<ManagedShareTargetManager>,
    file_name: String,
    file_path: String,
    file_size: u64,
    mime_type: String,
) -> Result<SharedApk, String> {
    let file_type = detect_file_type(&mime_type, &file_name);
    let apk = SharedApk::new(&file_name, &file_path, file_size, &mime_type, &file_type);
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.add(apk))
}

/// Confirm a shared APK (mark as confirmed, ready for processing).
#[tauri::command]
pub fn share_target_confirm(
    manager: State<ManagedShareTargetManager>,
    id: String,
) -> Result<SharedApk, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    m.confirm(&id)
}

/// Dismiss a shared APK.
#[tauri::command]
pub fn share_target_dismiss(
    manager: State<ManagedShareTargetManager>,
    id: String,
) -> Result<SharedApk, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    m.dismiss(&id)
}

/// Remove a shared APK entirely.
#[tauri::command]
pub fn share_target_remove(
    manager: State<ManagedShareTargetManager>,
    id: String,
) -> Result<Option<SharedApk>, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.remove(&id))
}

/// Set metadata on a shared APK (after parsing).
#[tauri::command]
pub fn share_target_set_metadata(
    manager: State<ManagedShareTargetManager>,
    id: String,
    package_name: String,
    version_code: i64,
    version_name: String,
    app_label: String,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    m.set_metadata(&id, &package_name, version_code, &version_name, &app_label)
}

/// Set error on a shared APK.
#[tauri::command]
pub fn share_target_set_error(
    manager: State<ManagedShareTargetManager>,
    id: String,
    error: String,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    m.set_error(&id, &error)
}

/// Clear all terminal (confirmed/dismissed/error) shares.
#[tauri::command]
pub fn share_target_clear_terminal(
    manager: State<ManagedShareTargetManager>,
) -> Result<usize, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.clear_terminal())
}

/// Clear all shares.
#[tauri::command]
pub fn share_target_clear_all(manager: State<ManagedShareTargetManager>) -> Result<usize, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(m.clear_all())
}

/// Check if the app was launched from a share intent (Android).
#[tauri::command]
pub fn share_target_was_launched_from_share() -> bool {
    was_launched_from_share()
}

/// Get share intent info from the current Android intent.
#[tauri::command]
pub fn share_target_get_intent_info() -> ShareIntentResult {
    get_share_intent_info()
}

/// Register the current share intent as a pending shared APK.
/// Returns the created SharedApk if a share intent was detected.
#[tauri::command]
pub fn share_target_register_intent(
    manager: State<ManagedShareTargetManager>,
) -> Result<Option<SharedApk>, String> {
    let info = get_share_intent_info();
    if !info.has_share {
        return Ok(None);
    }

    let mime_type = info.mime_type.clone().unwrap_or_default();
    if !mime_type.is_empty() && !is_supported_mime_type(&mime_type) {
        return Ok(None);
    }

    let file_name = info
        .file_name
        .clone()
        .unwrap_or_else(|| "shared_file.apk".to_string());
    let file_path = info.uri.clone().unwrap_or_default();
    let file_size = info.file_size.unwrap_or(0);
    let file_type = detect_file_type(&mime_type, &file_name);

    let apk = SharedApk::new(&file_name, &file_path, file_size, &mime_type, &file_type);
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock share target manager: {e}"))?;
    Ok(Some(m.add(apk)))
}

/// Detect file type from MIME type and file name.
#[tauri::command]
pub fn share_target_detect_file_type(mime_type: String, file_name: String) -> String {
    detect_file_type(&mime_type, &file_name)
}

/// Check if a MIME type is supported for sharing.
#[tauri::command]
pub fn share_target_is_supported_mime(mime_type: String) -> bool {
    is_supported_mime_type(&mime_type)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::share_target_manager::ShareStatus;

    #[test]
    fn test_detect_file_type_command() {
        assert_eq!(
            share_target_detect_file_type(
                "application/vnd.android.package-archive".into(),
                "app.apk".into()
            ),
            "apk"
        );
        assert_eq!(
            share_target_detect_file_type("application/zip".into(), "app.xapk".into()),
            "xapk"
        );
    }

    #[test]
    fn test_is_supported_mime_command() {
        assert!(share_target_is_supported_mime(
            "application/vnd.android.package-archive".into()
        ));
        assert!(share_target_is_supported_mime("application/zip".into()));
        assert!(!share_target_is_supported_mime("text/plain".into()));
    }

    #[test]
    fn test_manager_operations() {
        let manager = ManagedShareTargetManager(std::sync::Mutex::new(ShareTargetManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        assert_eq!(m.count(), 0);
        assert_eq!(m.pending_count(), 0);

        let apk = SharedApk::new(
            "test.apk",
            "/cache/test.apk",
            1024,
            "application/vnd.android.package-archive",
            "apk",
        );
        let id = apk.id.clone();
        m.add(apk);

        assert_eq!(m.count(), 1);
        assert_eq!(m.pending_count(), 1);

        // Set metadata
        m.set_metadata(&id, "com.example.app", 1, "1.0.0", "Test App")
            .expect("set_metadata failed");
        let fetched = m.get(&id).expect("get failed");
        assert_eq!(fetched.status, ShareStatus::Ready);

        // Confirm
        m.confirm(&id).expect("confirm failed");
        let fetched = m.get(&id).expect("get failed");
        assert_eq!(fetched.status, ShareStatus::Confirmed);
        assert_eq!(m.pending_count(), 0);
    }

    #[test]
    fn test_manager_dismiss() {
        let manager = ManagedShareTargetManager(std::sync::Mutex::new(ShareTargetManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        let apk = SharedApk::new("test.apk", "/cache/test.apk", 1024, "", "apk");
        let id = apk.id.clone();
        m.add(apk);

        m.dismiss(&id).expect("dismiss failed");
        let fetched = m.get(&id).expect("get failed");
        assert_eq!(fetched.status, ShareStatus::Dismissed);
        assert_eq!(m.pending_count(), 0);
    }

    #[test]
    fn test_manager_clear_terminal() {
        let manager = ManagedShareTargetManager(std::sync::Mutex::new(ShareTargetManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        let apk1 = SharedApk::new("a.apk", "/a.apk", 100, "", "apk");
        let apk2 = SharedApk::new("b.apk", "/b.apk", 100, "", "apk");
        let id1 = apk1.id.clone();
        let id2 = apk2.id.clone();
        m.add(apk1);
        m.add(apk2);

        m.confirm(&id1).expect("confirm failed");
        m.dismiss(&id2).expect("dismiss failed");

        assert_eq!(m.count(), 2);
        let cleared = m.clear_terminal();
        assert_eq!(cleared, 2);
        assert_eq!(m.count(), 0);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_was_launched_from_share_non_android() {
        assert!(!share_target_was_launched_from_share());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_get_intent_info_non_android() {
        let info = share_target_get_intent_info();
        assert!(!info.has_share);
        assert!(info.error.is_some());
    }
}
