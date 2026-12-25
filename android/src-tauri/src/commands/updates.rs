use std::collections::HashMap;
use tauri::State;

use crate::update_manager::{
    AvailableUpdate, UpdateManager, UpdateStatus, UpdateSummary, UpdateTask,
};

/// Managed update manager state.
pub struct ManagedUpdateManager(pub UpdateManager);

#[tauri::command]
pub fn updates_record_check(
    updates: State<ManagedUpdateManager>,
    installed_versions: HashMap<String, i64>,
    available_versions: Vec<AvailableUpdate>,
) -> UpdateSummary {
    updates
        .0
        .record_update_check(&installed_versions, available_versions)
}

#[tauri::command]
pub fn updates_list_available(updates: State<ManagedUpdateManager>) -> Vec<AvailableUpdate> {
    updates.0.list_available()
}

#[tauri::command]
pub fn updates_available_count(updates: State<ManagedUpdateManager>) -> usize {
    updates.0.available_count()
}

#[tauri::command]
pub fn updates_has_update(updates: State<ManagedUpdateManager>, package_name: String) -> bool {
    updates.0.has_update(&package_name)
}

#[tauri::command]
pub fn updates_get_available(
    updates: State<ManagedUpdateManager>,
    package_name: String,
) -> Option<AvailableUpdate> {
    updates.0.get_available(&package_name)
}

#[tauri::command]
pub fn updates_total_download_size(updates: State<ManagedUpdateManager>) -> u64 {
    updates.0.total_download_size()
}

#[tauri::command]
pub fn updates_last_check_at(updates: State<ManagedUpdateManager>) -> Option<i64> {
    updates.0.last_check_at()
}

#[tauri::command]
pub fn updates_create_task(
    updates: State<ManagedUpdateManager>,
    package_name: String,
) -> Result<UpdateTask, String> {
    updates.0.create_task(&package_name)
}

#[tauri::command]
pub fn updates_create_all_tasks(updates: State<ManagedUpdateManager>) -> Vec<UpdateTask> {
    updates.0.create_all_tasks()
}

#[tauri::command]
pub fn updates_list_tasks(updates: State<ManagedUpdateManager>) -> Vec<UpdateTask> {
    updates.0.list_tasks()
}

#[tauri::command]
pub fn updates_get_task(
    updates: State<ManagedUpdateManager>,
    package_name: String,
) -> Option<UpdateTask> {
    updates.0.get_task(&package_name)
}

#[tauri::command]
pub fn updates_set_task_status(
    updates: State<ManagedUpdateManager>,
    package_name: String,
    status: UpdateStatus,
) -> Result<(), String> {
    updates.0.set_task_status(&package_name, status)
}

#[tauri::command]
pub fn updates_set_task_progress(
    updates: State<ManagedUpdateManager>,
    package_name: String,
    progress_percent: f64,
) -> Result<(), String> {
    updates.0.set_task_progress(&package_name, progress_percent)
}

#[tauri::command]
pub fn updates_set_task_failed(
    updates: State<ManagedUpdateManager>,
    package_name: String,
    error: String,
) -> Result<(), String> {
    updates.0.set_task_failed(&package_name, &error)
}

#[tauri::command]
pub fn updates_remove_task(
    updates: State<ManagedUpdateManager>,
    package_name: String,
) -> Result<UpdateTask, String> {
    updates.0.remove_task(&package_name)
}

#[tauri::command]
pub fn updates_clear_available(updates: State<ManagedUpdateManager>, package_name: String) {
    updates.0.clear_available(&package_name);
}

#[tauri::command]
pub fn updates_clear_all(updates: State<ManagedUpdateManager>) {
    updates.0.clear_all();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_managed_update_manager() {
        let manager = ManagedUpdateManager(UpdateManager::new());
        assert_eq!(manager.0.available_count(), 0);

        let mut installed = HashMap::new();
        installed.insert("com.example.game".to_string(), 1);

        let available = vec![AvailableUpdate {
            package_name: "com.example.game".into(),
            game_id: "game-1".into(),
            game_name: "Test".into(),
            current_version_code: 0,
            available_version_code: 2,
            available_version_name: "2.0.0".into(),
            download_url: "https://example.com/update.apk".into(),
            size_bytes: 1000,
            changelog: None,
            min_sdk: 24,
            abis: vec![],
        }];

        let summary = manager.0.record_update_check(&installed, available);
        assert_eq!(summary.total_updates, 1);
    }
}
