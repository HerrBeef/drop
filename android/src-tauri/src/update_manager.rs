use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Information about an available update.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableUpdate {
    pub package_name: String,
    pub game_id: String,
    pub game_name: String,
    pub current_version_code: i64,
    pub available_version_code: i64,
    pub available_version_name: String,
    pub download_url: String,
    pub size_bytes: u64,
    pub changelog: Option<String>,
    pub min_sdk: i32,
    pub abis: Vec<String>,
}

impl AvailableUpdate {
    /// Returns true if this update is newer than the installed version.
    pub fn is_newer(&self) -> bool {
        self.available_version_code > self.current_version_code
    }

    /// Returns the version difference (how many versions behind).
    #[allow(dead_code)]
    pub fn version_gap(&self) -> i64 {
        (self.available_version_code - self.current_version_code).max(0)
    }
}

/// Status of an update installation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum UpdateStatus {
    Available,
    Downloading,
    ReadyToInstall,
    Installing,
    Completed,
    Failed,
}

/// An update task in the update queue.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTask {
    pub update: AvailableUpdate,
    pub status: UpdateStatus,
    pub progress_percent: f64,
    pub error_message: Option<String>,
}

impl UpdateTask {
    pub fn new(update: AvailableUpdate) -> Self {
        Self {
            update,
            status: UpdateStatus::Available,
            progress_percent: 0.0,
            error_message: None,
        }
    }

    /// Returns true if the update is in a terminal state.
    #[allow(dead_code)]
    pub fn is_terminal(&self) -> bool {
        matches!(self.status, UpdateStatus::Completed | UpdateStatus::Failed)
    }
}

/// Summary of available updates.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSummary {
    pub total_updates: usize,
    pub total_download_size: u64,
    pub updates: Vec<AvailableUpdate>,
}

/// Thread-safe update manager.
pub struct UpdateManager {
    available_updates: Arc<Mutex<HashMap<String, AvailableUpdate>>>,
    update_tasks: Arc<Mutex<HashMap<String, UpdateTask>>>,
    last_check_at: Arc<Mutex<Option<i64>>>,
}

impl Default for UpdateManager {
    fn default() -> Self {
        Self::new()
    }
}

impl UpdateManager {
    pub fn new() -> Self {
        Self {
            available_updates: Arc::new(Mutex::new(HashMap::new())),
            update_tasks: Arc::new(Mutex::new(HashMap::new())),
            last_check_at: Arc::new(Mutex::new(None)),
        }
    }

    /// Records the result of an update check from the server.
    ///
    /// `installed_versions` maps package_name -> installed versionCode.
    /// `available_versions` maps package_name -> AvailableUpdate from server.
    pub fn record_update_check(
        &self,
        installed_versions: &HashMap<String, i64>,
        available_versions: Vec<AvailableUpdate>,
    ) -> UpdateSummary {
        let mut updates = self
            .available_updates
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        updates.clear();

        let mut summary = UpdateSummary {
            total_updates: 0,
            total_download_size: 0,
            updates: Vec::new(),
        };

        for mut available in available_versions {
            // Only consider updates for installed packages
            let Some(installed_version) = installed_versions.get(&available.package_name) else {
                continue;
            };
            available.current_version_code = *installed_version;

            if available.is_newer() {
                summary.total_download_size += available.size_bytes;
                summary.updates.push(available.clone());
                updates.insert(available.package_name.clone(), available);
            }
        }

        summary.total_updates = summary.updates.len();

        // Record check timestamp
        if let Ok(mut last_check) = self.last_check_at.lock() {
            *last_check = Some(current_timestamp());
        }

        summary
    }

    /// Returns all available updates.
    pub fn list_available(&self) -> Vec<AvailableUpdate> {
        match self.available_updates.lock() {
            Ok(updates) => updates.values().cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns the number of available updates.
    pub fn available_count(&self) -> usize {
        self.available_updates.lock().map(|u| u.len()).unwrap_or(0)
    }

    /// Gets an available update by package name.
    pub fn get_available(&self, package_name: &str) -> Option<AvailableUpdate> {
        self.available_updates
            .lock()
            .ok()?
            .get(package_name)
            .cloned()
    }

    /// Checks if a specific package has an update available.
    pub fn has_update(&self, package_name: &str) -> bool {
        self.available_updates
            .lock()
            .map(|u| u.contains_key(package_name))
            .unwrap_or(false)
    }

    /// Creates an update task for a package.
    pub fn create_task(&self, package_name: &str) -> Result<UpdateTask, String> {
        let update = self
            .get_available(package_name)
            .ok_or(format!("No update available for {package_name}"))?;

        let task = UpdateTask::new(update);
        let mut tasks = self
            .update_tasks
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        tasks.insert(package_name.to_string(), task.clone());
        Ok(task)
    }

    /// Gets an update task by package name.
    pub fn get_task(&self, package_name: &str) -> Option<UpdateTask> {
        self.update_tasks.lock().ok()?.get(package_name).cloned()
    }

    /// Lists all update tasks.
    pub fn list_tasks(&self) -> Vec<UpdateTask> {
        match self.update_tasks.lock() {
            Ok(tasks) => tasks.values().cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Updates the status of an update task.
    pub fn set_task_status(&self, package_name: &str, status: UpdateStatus) -> Result<(), String> {
        let mut tasks = self
            .update_tasks
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks
            .get_mut(package_name)
            .ok_or(format!("No update task for {package_name}"))?;
        task.status = status;
        Ok(())
    }

    /// Updates the progress of an update task.
    pub fn set_task_progress(
        &self,
        package_name: &str,
        progress_percent: f64,
    ) -> Result<(), String> {
        let mut tasks = self
            .update_tasks
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks
            .get_mut(package_name)
            .ok_or(format!("No update task for {package_name}"))?;
        task.progress_percent = progress_percent.clamp(0.0, 100.0);
        Ok(())
    }

    /// Marks an update task as failed.
    pub fn set_task_failed(&self, package_name: &str, error: &str) -> Result<(), String> {
        let mut tasks = self
            .update_tasks
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks
            .get_mut(package_name)
            .ok_or(format!("No update task for {package_name}"))?;
        task.status = UpdateStatus::Failed;
        task.error_message = Some(error.to_string());
        Ok(())
    }

    /// Removes an update task (after completion or cancellation).
    pub fn remove_task(&self, package_name: &str) -> Result<UpdateTask, String> {
        let mut tasks = self
            .update_tasks
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        tasks
            .remove(package_name)
            .ok_or(format!("No update task for {package_name}"))
    }

    /// Removes the available update for a package (after successful update).
    pub fn clear_available(&self, package_name: &str) {
        if let Ok(mut updates) = self.available_updates.lock() {
            updates.remove(package_name);
        }
    }

    /// Clears all available updates and tasks.
    pub fn clear_all(&self) {
        if let Ok(mut updates) = self.available_updates.lock() {
            updates.clear();
        }
        if let Ok(mut tasks) = self.update_tasks.lock() {
            tasks.clear();
        }
    }

    /// Returns the timestamp of the last update check.
    pub fn last_check_at(&self) -> Option<i64> {
        *self.last_check_at.lock().ok()?
    }

    /// Returns the total download size of all available updates.
    pub fn total_download_size(&self) -> u64 {
        self.available_updates
            .lock()
            .map(|u| u.values().map(|update| update.size_bytes).sum())
            .unwrap_or(0)
    }

    /// Creates update tasks for all available updates (Update All).
    pub fn create_all_tasks(&self) -> Vec<UpdateTask> {
        let updates = self.list_available();
        let mut tasks = Vec::new();
        for update in updates {
            if let Ok(task) = self.create_task(&update.package_name) {
                tasks.push(task);
            }
        }
        tasks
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

    fn make_update(package_name: &str, current: i64, available: i64) -> AvailableUpdate {
        AvailableUpdate {
            package_name: package_name.to_string(),
            game_id: "game-1".into(),
            game_name: "Test Game".into(),
            current_version_code: current,
            available_version_code: available,
            available_version_name: "2.0.0".into(),
            download_url: "https://example.com/update.apk".into(),
            size_bytes: 50_000_000,
            changelog: Some("Bug fixes and improvements".into()),
            min_sdk: 24,
            abis: vec!["arm64-v8a".into()],
        }
    }

    #[test]
    fn test_available_update_is_newer() {
        let update = make_update("com.example.game", 1, 2);
        assert!(update.is_newer());

        let same = make_update("com.example.game", 2, 2);
        assert!(!same.is_newer());

        let older = make_update("com.example.game", 3, 2);
        assert!(!older.is_newer());
    }

    #[test]
    fn test_available_update_version_gap() {
        let update = make_update("com.example.game", 1, 5);
        assert_eq!(update.version_gap(), 4);

        let same = make_update("com.example.game", 3, 3);
        assert_eq!(same.version_gap(), 0);
    }

    #[test]
    fn test_update_task_new() {
        let update = make_update("com.example.game", 1, 2);
        let task = UpdateTask::new(update);
        assert_eq!(task.status, UpdateStatus::Available);
        assert_eq!(task.progress_percent, 0.0);
        assert!(!task.is_terminal());
    }

    #[test]
    fn test_update_task_is_terminal() {
        let update = make_update("com.example.game", 1, 2);
        let mut task = UpdateTask::new(update);

        assert!(!task.is_terminal());
        task.status = UpdateStatus::Completed;
        assert!(task.is_terminal());
        task.status = UpdateStatus::Failed;
        assert!(task.is_terminal());
        task.status = UpdateStatus::Downloading;
        assert!(!task.is_terminal());
    }

    #[test]
    fn test_manager_record_update_check() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        installed.insert("com.example.b".to_string(), 5);

        let available = vec![
            make_update("com.example.a", 0, 2), // update available (1 -> 2)
            make_update("com.example.b", 0, 5), // no update (5 -> 5)
            make_update("com.example.c", 0, 3), // not installed, skip
        ];

        let summary = manager.record_update_check(&installed, available);
        assert_eq!(summary.total_updates, 1);
        assert_eq!(summary.updates[0].package_name, "com.example.a");
        assert_eq!(manager.available_count(), 1);
    }

    #[test]
    fn test_manager_list_available() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        installed.insert("com.example.b".to_string(), 1);

        let available = vec![
            make_update("com.example.a", 0, 2),
            make_update("com.example.b", 0, 3),
        ];

        manager.record_update_check(&installed, available);
        assert_eq!(manager.list_available().len(), 2);
    }

    #[test]
    fn test_manager_has_update() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);

        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);

        assert!(manager.has_update("com.example.a"));
        assert!(!manager.has_update("com.example.b"));
    }

    #[test]
    fn test_manager_create_task() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);

        let task = manager
            .create_task("com.example.a")
            .expect("Failed to create");
        assert_eq!(task.status, UpdateStatus::Available);
        assert_eq!(task.update.package_name, "com.example.a");
    }

    #[test]
    fn test_manager_create_task_no_update() {
        let manager = UpdateManager::new();
        assert!(manager.create_task("com.example.nonexistent").is_err());
    }

    #[test]
    fn test_manager_set_task_status() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        manager
            .set_task_status("com.example.a", UpdateStatus::Downloading)
            .expect("Failed to set status");
        let task = manager.get_task("com.example.a").unwrap();
        assert_eq!(task.status, UpdateStatus::Downloading);
    }

    #[test]
    fn test_manager_set_task_progress() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        manager
            .set_task_progress("com.example.a", 45.5)
            .expect("Failed to set progress");
        let task = manager.get_task("com.example.a").unwrap();
        assert_eq!(task.progress_percent, 45.5);
    }

    #[test]
    fn test_manager_set_task_progress_clamped() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        manager.set_task_progress("com.example.a", 150.0).unwrap();
        assert_eq!(
            manager.get_task("com.example.a").unwrap().progress_percent,
            100.0
        );

        manager.set_task_progress("com.example.a", -10.0).unwrap();
        assert_eq!(
            manager.get_task("com.example.a").unwrap().progress_percent,
            0.0
        );
    }

    #[test]
    fn test_manager_set_task_failed() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        manager
            .set_task_failed("com.example.a", "Network timeout")
            .expect("Failed to set failed");
        let task = manager.get_task("com.example.a").unwrap();
        assert_eq!(task.status, UpdateStatus::Failed);
        assert_eq!(task.error_message, Some("Network timeout".into()));
    }

    #[test]
    fn test_manager_remove_task() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        let removed = manager
            .remove_task("com.example.a")
            .expect("Failed to remove");
        assert_eq!(removed.update.package_name, "com.example.a");
        assert!(manager.get_task("com.example.a").is_none());
    }

    #[test]
    fn test_manager_clear_available() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        assert!(manager.has_update("com.example.a"));

        manager.clear_available("com.example.a");
        assert!(!manager.has_update("com.example.a"));
    }

    #[test]
    fn test_manager_clear_all() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        manager.record_update_check(&installed, vec![make_update("com.example.a", 0, 2)]);
        manager.create_task("com.example.a").unwrap();

        manager.clear_all();
        assert_eq!(manager.available_count(), 0);
        assert!(manager.list_tasks().is_empty());
    }

    #[test]
    fn test_manager_total_download_size() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        installed.insert("com.example.b".to_string(), 1);

        manager.record_update_check(
            &installed,
            vec![
                make_update("com.example.a", 0, 2),
                make_update("com.example.b", 0, 2),
            ],
        );

        assert_eq!(manager.total_download_size(), 100_000_000); // 2 * 50MB
    }

    #[test]
    fn test_manager_create_all_tasks() {
        let manager = UpdateManager::new();

        let mut installed = HashMap::new();
        installed.insert("com.example.a".to_string(), 1);
        installed.insert("com.example.b".to_string(), 1);

        manager.record_update_check(
            &installed,
            vec![
                make_update("com.example.a", 0, 2),
                make_update("com.example.b", 0, 2),
            ],
        );

        let tasks = manager.create_all_tasks();
        assert_eq!(tasks.len(), 2);
        assert_eq!(manager.list_tasks().len(), 2);
    }

    #[test]
    fn test_manager_last_check_at() {
        let manager = UpdateManager::new();
        assert!(manager.last_check_at().is_none());

        let installed = HashMap::new();
        manager.record_update_check(&installed, vec![]);
        assert!(manager.last_check_at().is_some());
    }

    #[test]
    fn test_update_status_serialization() {
        assert_eq!(
            serde_json::to_string(&UpdateStatus::Available).unwrap(),
            "\"available\""
        );
        assert_eq!(
            serde_json::to_string(&UpdateStatus::Downloading).unwrap(),
            "\"downloading\""
        );
        assert_eq!(
            serde_json::to_string(&UpdateStatus::ReadyToInstall).unwrap(),
            "\"readyToInstall\""
        );
    }

    #[test]
    fn test_available_update_serialization() {
        let update = make_update("com.example.game", 1, 2);
        let json = serde_json::to_string(&update).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("currentVersionCode"));
        assert!(json.contains("availableVersionCode"));
        assert!(json.contains("downloadUrl"));
        assert!(json.contains("sizeBytes"));

        let deserialized: AvailableUpdate =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
        assert_eq!(deserialized.available_version_code, 2);
    }

    #[test]
    fn test_update_summary_serialization() {
        let summary = UpdateSummary {
            total_updates: 3,
            total_download_size: 150_000_000,
            updates: vec![],
        };

        let json = serde_json::to_string(&summary).expect("Failed to serialize");
        assert!(json.contains("totalUpdates"));
        assert!(json.contains("totalDownloadSize"));
    }
}
