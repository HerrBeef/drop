use tauri::State;

use crate::android::apk_parser::{
    ApkFileType, ApkMetadata, CompatibilityResult, KNOWN_ABIS, check_compatibility,
    is_valid_package_name, parse_apk,
};
use crate::android::package_installer::{InstallResult, install_apk, uninstall_package};
use crate::download_manager::{
    DownloadManager, DownloadQueueSummary, DownloadStatus, DownloadTask,
};

/// Managed download manager state.
pub struct ManagedDownloadManager(pub DownloadManager);

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnqueueDownloadRequest {
    pub game_id: String,
    pub game_name: String,
    pub version_id: String,
    pub url: String,
    pub destination_path: String,
    pub total_bytes: u64,
}

#[tauri::command]
pub fn enqueue_download(
    manager: State<ManagedDownloadManager>,
    request: EnqueueDownloadRequest,
) -> Result<String, String> {
    let task = DownloadTask::new(
        &request.game_id,
        &request.game_name,
        &request.version_id,
        &request.url,
        &request.destination_path,
        request.total_bytes,
    );
    manager.0.enqueue(task)
}

#[tauri::command]
pub fn list_downloads(manager: State<ManagedDownloadManager>) -> Vec<DownloadTask> {
    manager.0.list()
}

#[tauri::command]
pub fn get_download(manager: State<ManagedDownloadManager>, id: String) -> Option<DownloadTask> {
    manager.0.get(&id)
}

#[tauri::command]
pub fn pause_download(manager: State<ManagedDownloadManager>, id: String) -> Result<(), String> {
    manager.0.pause(&id)
}

#[tauri::command]
pub fn resume_download(manager: State<ManagedDownloadManager>, id: String) -> Result<(), String> {
    manager.0.resume(&id)
}

#[tauri::command]
pub fn cancel_download(manager: State<ManagedDownloadManager>, id: String) -> Result<(), String> {
    manager.0.cancel(&id)
}

#[tauri::command]
pub fn remove_download(manager: State<ManagedDownloadManager>, id: String) -> Result<(), String> {
    manager.0.remove(&id).map(|_| ())
}

#[tauri::command]
pub fn clear_finished_downloads(manager: State<ManagedDownloadManager>) -> usize {
    manager.0.clear_finished()
}

#[tauri::command]
pub fn get_download_summary(manager: State<ManagedDownloadManager>) -> DownloadQueueSummary {
    manager.0.summary()
}

#[tauri::command]
pub fn update_download_status(
    manager: State<ManagedDownloadManager>,
    id: String,
    status: DownloadStatus,
) -> Result<(), String> {
    manager.0.set_status(&id, status)
}

#[tauri::command]
pub fn update_download_progress(
    manager: State<ManagedDownloadManager>,
    id: String,
    downloaded_bytes: u64,
) -> Result<(), String> {
    manager.0.set_progress(&id, downloaded_bytes)
}

#[tauri::command]
pub fn install_apk_command(apk_path: String, package_name: String) -> InstallResult {
    install_apk(&apk_path, &package_name)
}

#[tauri::command]
pub fn uninstall_package_command(package_name: String) -> InstallResult {
    uninstall_package(&package_name)
}

#[tauri::command]
pub fn check_apk_compatibility(
    apk_min_sdk: i32,
    apk_abis: Vec<String>,
    device_sdk: i32,
    device_abis: Vec<String>,
) -> CompatibilityResult {
    check_compatibility(apk_min_sdk, &apk_abis, device_sdk, &device_abis)
}

#[tauri::command]
pub fn validate_package_name(package_name: String) -> bool {
    is_valid_package_name(&package_name)
}

#[tauri::command]
pub fn get_apk_file_type(path: String) -> ApkFileType {
    ApkFileType::from_path(&path)
}

#[tauri::command]
pub fn parse_apk_metadata(path: String) -> Result<ApkMetadata, String> {
    parse_apk(&path)
}

#[tauri::command]
pub fn is_split_apk_format(path: String) -> bool {
    ApkFileType::from_path(&path).is_split_format()
}

#[tauri::command]
pub fn get_download_progress_percent(
    manager: State<ManagedDownloadManager>,
    id: String,
) -> Result<f64, String> {
    let task = manager.0.get(&id).ok_or(format!("Task {id} not found"))?;
    Ok(task.progress_percent())
}

#[tauri::command]
pub fn fail_download(
    manager: State<ManagedDownloadManager>,
    id: String,
    error: String,
) -> Result<(), String> {
    manager.0.set_failed(&id, &error)
}

#[tauri::command]
pub fn get_known_abis() -> Vec<String> {
    KNOWN_ABIS.iter().map(|s| s.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_enqueue_download_request_serialization() {
        let req = EnqueueDownloadRequest {
            game_id: "game-1".into(),
            game_name: "Test Game".into(),
            version_id: "v1".into(),
            url: "https://example.com/game.apk".into(),
            destination_path: "/tmp/game.apk".into(),
            total_bytes: 5000,
        };

        let json = serde_json::to_string(&req).expect("Failed to serialize");
        assert!(json.contains("gameId"));
        assert!(json.contains("gameName"));
        assert!(json.contains("versionId"));
        assert!(json.contains("destinationPath"));
        assert!(json.contains("totalBytes"));
    }

    #[test]
    fn test_managed_download_manager() {
        let manager = ManagedDownloadManager(DownloadManager::new());
        let task = DownloadTask::new(
            "game-1",
            "Test Game",
            "v1",
            "https://example.com/game.apk",
            "/tmp/game.apk",
            1000,
        );
        let id = manager.0.enqueue(task).expect("Failed to enqueue");
        assert!(!id.is_empty());
        assert_eq!(manager.0.list().len(), 1);
    }

    #[test]
    fn test_validate_package_name() {
        assert!(validate_package_name("com.example.app".into()));
        assert!(!validate_package_name("invalid".into()));
        assert!(!validate_package_name("".into()));
    }

    #[test]
    fn test_get_apk_file_type() {
        assert_eq!(get_apk_file_type("app.apk".into()), ApkFileType::Apk);
        assert_eq!(get_apk_file_type("app.xapk".into()), ApkFileType::Xapk);
        assert_eq!(get_apk_file_type("app.zip".into()), ApkFileType::Unknown);
    }

    #[test]
    fn test_check_apk_compatibility() {
        let result =
            check_apk_compatibility(24, vec!["arm64-v8a".into()], 34, vec!["arm64-v8a".into()]);
        assert!(result.compatible);
        assert_eq!(result.matched_abi, Some("arm64-v8a".into()));

        let result = check_apk_compatibility(34, vec![], 28, vec!["arm64-v8a".into()]);
        assert!(!result.compatible);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_install_apk_command_non_android() {
        let result = install_apk_command("/tmp/app.apk".into(), "com.example.app".into());
        assert_eq!(
            result.status,
            crate::android::package_installer::InstallStatus::Failed
        );
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_uninstall_package_command_non_android() {
        let result = uninstall_package_command("com.example.app".into());
        assert_eq!(
            result.status,
            crate::android::package_installer::InstallStatus::Failed
        );
    }
}
