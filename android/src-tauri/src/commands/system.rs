use tauri::State;

use crate::cloud_save_auto_sync::{AutoSyncConfig, AutoSyncStatus, CloudSaveAutoSync};
use crate::cloud_save_manager::{CloudSaveManager, SaveSlot, SaveSyncDirection};
use crate::cloud_save_sync::{CloudSaveSync, SyncResult};
use crate::lifecycle_handler::{LifecycleHandler, LifecycleState};
use crate::notification_manager::{Notification, NotificationManager};
use crate::settings::ManagedSettings;

/// Managed cloud save manager state.
pub struct ManagedCloudSaveManager(pub CloudSaveManager);

/// Managed lifecycle handler state.
pub struct ManagedLifecycleHandler(pub LifecycleHandler);

/// Managed notification manager state.
pub struct ManagedNotificationManager(pub NotificationManager);

/// Managed auto-sync state.
pub struct ManagedCloudSaveAutoSync(pub std::sync::Arc<CloudSaveAutoSync>);

// === Cloud Save Commands ===

#[tauri::command]
pub fn saves_create_slot(
    saves: State<ManagedCloudSaveManager>,
    game_id: String,
    package_name: String,
    slot_index: u32,
    name: String,
) -> Result<SaveSlot, String> {
    saves
        .0
        .create_slot(&game_id, &package_name, slot_index, &name)
}

#[tauri::command]
pub fn saves_get_slot(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
) -> Option<SaveSlot> {
    saves.0.get_slot(&package_name, slot_index)
}

#[tauri::command]
pub fn saves_list_slots(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
) -> Vec<SaveSlot> {
    saves.0.list_slots(&package_name)
}

#[tauri::command]
pub fn saves_list_all(saves: State<ManagedCloudSaveManager>) -> Vec<SaveSlot> {
    saves.0.list_all_slots()
}

#[tauri::command]
pub fn saves_delete_slot(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
) -> Result<SaveSlot, String> {
    saves.0.delete_slot(&package_name, slot_index)
}

#[tauri::command]
pub fn saves_update_local_file(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
    local_path: String,
    size_bytes: u64,
    checksum: String,
) -> Result<(), String> {
    saves.0.update_local_file(
        &package_name,
        slot_index,
        &local_path,
        size_bytes,
        &checksum,
    )
}

#[tauri::command]
pub fn saves_mark_synced(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
    remote_object_id: String,
    checksum: String,
) -> Result<(), String> {
    saves
        .0
        .mark_synced(&package_name, slot_index, &remote_object_id, &checksum)
}

#[tauri::command]
pub fn saves_mark_conflict(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
) -> Result<(), String> {
    saves.0.mark_conflict(&package_name, slot_index)
}

#[tauri::command]
pub fn saves_resolve_conflict(
    saves: State<ManagedCloudSaveManager>,
    package_name: String,
    slot_index: u32,
    keep_local: bool,
) -> Result<SaveSyncDirection, String> {
    saves
        .0
        .resolve_conflict(&package_name, slot_index, keep_local)
}

#[tauri::command]
pub fn saves_pending_uploads(saves: State<ManagedCloudSaveManager>) -> Vec<SaveSlot> {
    saves.0.pending_uploads()
}

#[tauri::command]
pub fn saves_conflicts(saves: State<ManagedCloudSaveManager>) -> Vec<SaveSlot> {
    saves.0.conflicts()
}

#[tauri::command]
pub fn saves_total_size(saves: State<ManagedCloudSaveManager>) -> u64 {
    saves.0.total_size_bytes()
}

#[tauri::command]
pub fn saves_slot_count(saves: State<ManagedCloudSaveManager>, package_name: String) -> usize {
    saves.0.slot_count(&package_name)
}

// === Cloud Save Sync Commands ===

/// List save slots from the server for a game.
#[tauri::command]
pub async fn saves_sync_list_remote(
    settings: State<'_, ManagedSettings>,
    game_id: String,
) -> Result<Vec<crate::cloud_save_sync::ServerSaveSlot>, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.list_remote_slots(&game_id).await
}

/// Create a new save slot on the server.
#[tauri::command]
pub async fn saves_sync_create_remote(
    settings: State<'_, ManagedSettings>,
    game_id: String,
) -> Result<crate::cloud_save_sync::ServerSaveSlot, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.create_remote_slot(&game_id).await
}

/// Sync all pending local uploads to the server.
#[tauri::command]
pub async fn saves_sync_push(
    saves: State<'_, ManagedCloudSaveManager>,
    settings: State<'_, ManagedSettings>,
    game_id: String,
    package_name: String,
) -> Result<SyncResult, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    Ok(sync
        .sync_pending_uploads(&saves.0, &game_id, &package_name)
        .await)
}

/// Download a remote save and extract it locally.
#[tauri::command]
pub async fn saves_sync_pull(
    saves: State<'_, ManagedCloudSaveManager>,
    settings: State<'_, ManagedSettings>,
    game_id: String,
    package_name: String,
    slot_index: u32,
    target_dir: String,
) -> Result<Vec<String>, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.download_and_extract(
        &saves.0,
        &game_id,
        &package_name,
        slot_index,
        std::path::Path::new(&target_dir),
    )
    .await
}

/// Delete a save slot on the server.
#[tauri::command]
pub async fn saves_sync_delete_remote(
    settings: State<'_, ManagedSettings>,
    game_id: String,
    slot_index: u32,
) -> Result<(), String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.delete_remote_slot(&game_id, slot_index).await
}

// === Auto-Sync Commands ===

/// Get the auto-sync status.
#[tauri::command]
pub fn saves_auto_sync_status(
    auto_sync: State<ManagedCloudSaveAutoSync>,
    saves: State<ManagedCloudSaveManager>,
) -> AutoSyncStatus {
    auto_sync.0.status(&saves.0)
}

/// Get the auto-sync configuration.
#[tauri::command]
pub fn saves_auto_sync_get_config(auto_sync: State<ManagedCloudSaveAutoSync>) -> AutoSyncConfig {
    auto_sync.0.config()
}

/// Set the auto-sync configuration.
#[tauri::command]
pub fn saves_auto_sync_set_config(
    auto_sync: State<ManagedCloudSaveAutoSync>,
    config: AutoSyncConfig,
) {
    auto_sync.0.set_config(config);
}

/// Enable or disable auto-sync.
#[tauri::command]
pub fn saves_auto_sync_set_enabled(auto_sync: State<ManagedCloudSaveAutoSync>, enabled: bool) {
    auto_sync.0.set_enabled(enabled);
}

/// Set the auto-sync interval in minutes.
#[tauri::command]
pub fn saves_auto_sync_set_interval(auto_sync: State<ManagedCloudSaveAutoSync>, minutes: u64) {
    auto_sync.0.set_interval_minutes(minutes);
}

/// Trigger an immediate sync.
#[tauri::command]
pub async fn saves_auto_sync_trigger(
    auto_sync: State<'_, ManagedCloudSaveAutoSync>,
    saves: State<'_, ManagedCloudSaveManager>,
    settings: State<'_, ManagedSettings>,
) -> Result<usize, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let uploaded = CloudSaveAutoSync::sync_all_pending(&store, &saves.0).await;
    auto_sync.0.record_sync();
    Ok(uploaded)
}

// === Script Browser Commands ===

/// List available community scripts from the server.
#[tauri::command]
pub async fn saves_list_scripts(
    settings: State<'_, ManagedSettings>,
) -> Result<Vec<crate::cloud_save_sync::ScriptEntry>, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.list_scripts().await
}

/// Get a specific script's content from the server.
#[tauri::command]
pub async fn saves_get_script(
    settings: State<'_, ManagedSettings>,
    slug: String,
) -> Result<crate::cloud_save_sync::ScriptContent, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.get_script(&slug).await
}

/// Get ratings for a script from the server.
#[tauri::command]
pub async fn saves_get_script_ratings(
    settings: State<'_, ManagedSettings>,
    slug: String,
) -> Result<crate::cloud_save_sync::ScriptRatingInfo, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.get_script_ratings(&slug).await
}

/// Submit a rating for a script.
#[tauri::command]
pub async fn saves_submit_rating(
    settings: State<'_, ManagedSettings>,
    slug: String,
    rating: i32,
    comment: Option<String>,
) -> Result<(), String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Lock error: {e}"))?
        .clone();
    let sync = CloudSaveSync::new(std::sync::Arc::new(store));
    sync.submit_rating(&slug, rating, comment).await
}

// === Lifecycle Commands ===

#[tauri::command]
pub fn lifecycle_get_state(lifecycle: State<ManagedLifecycleHandler>) -> LifecycleState {
    lifecycle.0.current_state()
}

#[tauri::command]
pub fn lifecycle_is_foreground(lifecycle: State<ManagedLifecycleHandler>) -> bool {
    lifecycle.0.is_foreground()
}

#[tauri::command]
pub fn lifecycle_transition(lifecycle: State<ManagedLifecycleHandler>, state: LifecycleState) {
    lifecycle.0.transition(state);
}

// === Notification Commands ===

#[tauri::command]
pub fn notifications_list(notifications: State<ManagedNotificationManager>) -> Vec<Notification> {
    notifications.0.list()
}

#[tauri::command]
pub fn notifications_list_unread(
    notifications: State<ManagedNotificationManager>,
) -> Vec<Notification> {
    notifications.0.list_unread()
}

#[tauri::command]
pub fn notifications_unread_count(notifications: State<ManagedNotificationManager>) -> usize {
    notifications.0.unread_count()
}

#[tauri::command]
pub fn notifications_mark_read(
    notifications: State<ManagedNotificationManager>,
    id: String,
) -> Result<(), String> {
    notifications.0.mark_read(&id)
}

#[tauri::command]
pub fn notifications_mark_all_read(notifications: State<ManagedNotificationManager>) {
    notifications.0.mark_all_read();
}

#[tauri::command]
pub fn notifications_dismiss(
    notifications: State<ManagedNotificationManager>,
    id: String,
) -> Result<(), String> {
    notifications.0.dismiss(&id)
}

#[tauri::command]
pub fn notifications_clear_all(notifications: State<ManagedNotificationManager>) {
    notifications.0.clear_all();
}

#[tauri::command]
pub fn notifications_notify_download_completed(
    notifications: State<ManagedNotificationManager>,
    game_name: String,
) -> String {
    notifications.0.notify_download_completed(&game_name)
}

#[tauri::command]
pub fn notifications_notify_update_available(
    notifications: State<ManagedNotificationManager>,
    game_name: String,
    version: String,
) -> String {
    notifications
        .0
        .notify_update_available(&game_name, &version)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_managed_cloud_save_manager() {
        let saves = ManagedCloudSaveManager(CloudSaveManager::new(5, 10));
        saves
            .0
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .expect("Failed to create");
        assert_eq!(saves.0.slot_count("com.example.game"), 1);
    }

    #[test]
    fn test_managed_lifecycle_handler() {
        let lifecycle = ManagedLifecycleHandler(LifecycleHandler::new());
        assert!(lifecycle.0.is_foreground());
        lifecycle.0.transition(LifecycleState::Background);
        assert!(!lifecycle.0.is_foreground());
    }

    #[test]
    fn test_managed_notification_manager() {
        let notifications = ManagedNotificationManager(NotificationManager::new());
        notifications.0.notify_download_completed("Test Game");
        assert_eq!(notifications.0.unread_count(), 1);
    }
}
