use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use log::{debug, info, warn};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

use crate::cloud_save_manager::CloudSaveManager;
use crate::cloud_save_sync::CloudSaveSync;
use crate::settings::SettingsStore;

/// Configuration for automatic background sync.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoSyncConfig {
    pub enabled: bool,
    pub interval_minutes: u64,
    pub sync_on_background: bool,
    pub wifi_only: bool,
}

impl Default for AutoSyncConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            interval_minutes: 15,
            sync_on_background: true,
            wifi_only: true,
        }
    }
}

/// Status of the auto-sync service.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoSyncStatus {
    pub enabled: bool,
    pub running: bool,
    pub interval_minutes: u64,
    pub last_sync_at: Option<i64>,
    pub pending_count: usize,
}

/// Manages automatic background sync configuration and status.
///
/// The actual background task is spawned from lib.rs setup and accesses
/// Tauri state via the app handle.
pub struct CloudSaveAutoSync {
    config: Arc<Mutex<AutoSyncConfig>>,
    last_sync_at: Arc<Mutex<Option<i64>>>,
    running: Arc<Mutex<bool>>,
    notify: Arc<Notify>,
}

impl CloudSaveAutoSync {
    pub fn new() -> Self {
        Self {
            config: Arc::new(Mutex::new(AutoSyncConfig::default())),
            last_sync_at: Arc::new(Mutex::new(None)),
            running: Arc::new(Mutex::new(false)),
            notify: Arc::new(Notify::new()),
        }
    }

    /// Get the current configuration.
    pub fn config(&self) -> AutoSyncConfig {
        self.config.lock().map(|c| c.clone()).unwrap_or_default()
    }

    /// Update the configuration.
    pub fn set_config(&self, config: AutoSyncConfig) {
        if let Ok(mut c) = self.config.lock() {
            *c = config;
        }
        self.notify.notify_one();
    }

    /// Set whether auto-sync is enabled.
    pub fn set_enabled(&self, enabled: bool) {
        if let Ok(mut c) = self.config.lock() {
            c.enabled = enabled;
        }
        self.notify.notify_one();
    }

    /// Set the sync interval in minutes.
    pub fn set_interval_minutes(&self, minutes: u64) {
        if let Ok(mut c) = self.config.lock() {
            c.interval_minutes = minutes.max(1);
        }
        self.notify.notify_one();
    }

    /// Get the current status.
    pub fn status(&self, manager: &CloudSaveManager) -> AutoSyncStatus {
        let config = self.config();
        let running = self.running.lock().map(|r| *r).unwrap_or(false);
        let last_sync_at = self.last_sync_at.lock().ok().and_then(|l| *l);
        let pending_count = manager.pending_uploads().len();

        AutoSyncStatus {
            enabled: config.enabled,
            running,
            interval_minutes: config.interval_minutes,
            last_sync_at,
            pending_count,
        }
    }

    /// Get a reference to the notify for the background task.
    pub fn notify(&self) -> Arc<Notify> {
        self.notify.clone()
    }

    /// Get a reference to the config for the background task.
    pub fn config_ref(&self) -> Arc<Mutex<AutoSyncConfig>> {
        self.config.clone()
    }

    /// Get a reference to the running flag for the background task.
    pub fn running_ref(&self) -> Arc<Mutex<bool>> {
        self.running.clone()
    }

    /// Get a reference to the last_sync_at for the background task.
    pub fn last_sync_ref(&self) -> Arc<Mutex<Option<i64>>> {
        self.last_sync_at.clone()
    }

    /// Record that a sync just completed.
    pub fn record_sync(&self) {
        if let Ok(mut last) = self.last_sync_at.lock() {
            *last = Some(current_timestamp());
        }
    }

    /// Perform a single sync pass for all games with pending uploads.
    pub async fn sync_all_pending(settings: &SettingsStore, manager: &CloudSaveManager) -> usize {
        let sync = CloudSaveSync::new(Arc::new(settings.clone()));
        let pending = manager.pending_uploads();
        let mut by_game: HashMap<(String, String), ()> = HashMap::new();
        for slot in &pending {
            by_game.insert((slot.game_id.clone(), slot.package_name.clone()), ());
        }

        let mut total_uploaded = 0;
        for (game_id, package_name) in by_game.keys() {
            debug!("Auto-sync: syncing pending slots for {package_name}");
            let result = sync
                .sync_pending_uploads(manager, game_id, package_name)
                .await;
            total_uploaded += result.uploaded;
            if result.uploaded > 0 {
                info!(
                    "Auto-sync: uploaded {} save(s) for {}",
                    result.uploaded, package_name
                );
            }
            if !result.errors.is_empty() {
                warn!("Auto-sync errors for {}: {:?}", package_name, result.errors);
            }
        }
        total_uploaded
    }
}

impl Default for CloudSaveAutoSync {
    fn default() -> Self {
        Self::new()
    }
}

/// Returns the current Unix timestamp in milliseconds.
fn current_timestamp() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_auto_sync_config_default() {
        let config = AutoSyncConfig::default();
        assert!(!config.enabled);
        assert_eq!(config.interval_minutes, 15);
        assert!(config.sync_on_background);
        assert!(config.wifi_only);
    }

    #[test]
    fn test_auto_sync_new() {
        let sync = CloudSaveAutoSync::new();
        let config = sync.config();
        assert!(!config.enabled);
        assert_eq!(config.interval_minutes, 15);
    }

    #[test]
    fn test_auto_sync_set_enabled() {
        let sync = CloudSaveAutoSync::new();
        sync.set_enabled(true);
        assert!(sync.config().enabled);
        sync.set_enabled(false);
        assert!(!sync.config().enabled);
    }

    #[test]
    fn test_auto_sync_set_interval() {
        let sync = CloudSaveAutoSync::new();
        sync.set_interval_minutes(30);
        assert_eq!(sync.config().interval_minutes, 30);
    }

    #[test]
    fn test_auto_sync_set_interval_minimum() {
        let sync = CloudSaveAutoSync::new();
        sync.set_interval_minutes(0);
        assert_eq!(sync.config().interval_minutes, 1);
    }

    #[test]
    fn test_auto_sync_set_config() {
        let sync = CloudSaveAutoSync::new();
        let config = AutoSyncConfig {
            enabled: true,
            interval_minutes: 5,
            sync_on_background: false,
            wifi_only: false,
        };
        sync.set_config(config);
        let updated = sync.config();
        assert!(updated.enabled);
        assert_eq!(updated.interval_minutes, 5);
        assert!(!updated.sync_on_background);
        assert!(!updated.wifi_only);
    }

    #[test]
    fn test_auto_sync_status() {
        let sync = CloudSaveAutoSync::new();
        let manager = CloudSaveManager::new(5, 10);
        let status = sync.status(&manager);
        assert!(!status.enabled);
        assert!(!status.running);
        assert_eq!(status.interval_minutes, 15);
        assert!(status.last_sync_at.is_none());
        assert_eq!(status.pending_count, 0);
    }

    #[test]
    fn test_auto_sync_status_with_pending() {
        let sync = CloudSaveAutoSync::new();
        let manager = CloudSaveManager::new(5, 10);
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .expect("Failed to create slot");
        let status = sync.status(&manager);
        assert_eq!(status.pending_count, 1);
    }

    #[test]
    fn test_auto_sync_config_serialization() {
        let config = AutoSyncConfig {
            enabled: true,
            interval_minutes: 10,
            sync_on_background: true,
            wifi_only: false,
        };
        let json = serde_json::to_string(&config).expect("Failed to serialize");
        let parsed: AutoSyncConfig = serde_json::from_str(&json).expect("Failed to parse");
        assert_eq!(parsed.enabled, config.enabled);
        assert_eq!(parsed.interval_minutes, config.interval_minutes);
    }

    #[test]
    fn test_auto_sync_record_sync() {
        let sync = CloudSaveAutoSync::new();
        let manager = CloudSaveManager::new(5, 10);
        assert!(sync.status(&manager).last_sync_at.is_none());
        sync.record_sync();
        assert!(sync.status(&manager).last_sync_at.is_some());
    }
}
