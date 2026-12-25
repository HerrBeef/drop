use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

/// Status of a download task.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DownloadStatus {
    Queued,
    Downloading,
    Paused,
    Completed,
    Failed,
    Cancelled,
}

/// A single download task.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: String,
    pub game_id: String,
    pub game_name: String,
    pub version_id: String,
    pub url: String,
    pub destination_path: String,
    pub status: DownloadStatus,
    pub total_bytes: u64,
    pub downloaded_bytes: u64,
    pub error_message: Option<String>,
}

impl DownloadTask {
    pub fn new(
        game_id: &str,
        game_name: &str,
        version_id: &str,
        url: &str,
        destination_path: &str,
        total_bytes: u64,
    ) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            game_id: game_id.to_string(),
            game_name: game_name.to_string(),
            version_id: version_id.to_string(),
            url: url.to_string(),
            destination_path: destination_path.to_string(),
            status: DownloadStatus::Queued,
            total_bytes,
            downloaded_bytes: 0,
            error_message: None,
        }
    }

    /// Returns download progress as a percentage (0.0 - 100.0).
    pub fn progress_percent(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64) * 100.0
    }

    /// Returns true if the download is in a terminal state.
    pub fn is_terminal(&self) -> bool {
        matches!(
            self.status,
            DownloadStatus::Completed | DownloadStatus::Failed | DownloadStatus::Cancelled
        )
    }

    /// Returns true if the download can be paused.
    pub fn can_pause(&self) -> bool {
        matches!(
            self.status,
            DownloadStatus::Downloading | DownloadStatus::Queued
        )
    }

    /// Returns true if the download can be resumed.
    pub fn can_resume(&self) -> bool {
        matches!(self.status, DownloadStatus::Paused)
    }

    /// Returns true if the download can be cancelled.
    pub fn can_cancel(&self) -> bool {
        !self.is_terminal()
    }
}

/// Summary of the download queue.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadQueueSummary {
    pub total: usize,
    pub queued: usize,
    pub downloading: usize,
    pub paused: usize,
    pub completed: usize,
    pub failed: usize,
    pub total_bytes: u64,
    pub downloaded_bytes: u64,
}

/// Thread-safe download queue manager.
pub struct DownloadManager {
    tasks: Arc<Mutex<HashMap<String, DownloadTask>>>,
    order: Arc<Mutex<Vec<String>>>,
}

impl Default for DownloadManager {
    fn default() -> Self {
        Self::new()
    }
}

impl DownloadManager {
    pub fn new() -> Self {
        Self {
            tasks: Arc::new(Mutex::new(HashMap::new())),
            order: Arc::new(Mutex::new(Vec::new())),
        }
    }

    /// Adds a new download task to the queue.
    pub fn enqueue(&self, task: DownloadTask) -> Result<String, String> {
        let id = task.id.clone();
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        if tasks.contains_key(&id) {
            return Err(format!("Task {id} already exists"));
        }
        tasks.insert(id.clone(), task);
        drop(tasks);

        let mut order = self.order.lock().map_err(|e| format!("Lock error: {e}"))?;
        order.push(id.clone());
        Ok(id)
    }

    /// Gets a download task by ID.
    pub fn get(&self, id: &str) -> Option<DownloadTask> {
        self.tasks.lock().ok()?.get(id).cloned()
    }

    /// Lists all download tasks in queue order.
    pub fn list(&self) -> Vec<DownloadTask> {
        let order = match self.order.lock() {
            Ok(o) => o,
            Err(_) => return Vec::new(),
        };
        let tasks = match self.tasks.lock() {
            Ok(t) => t,
            Err(_) => return Vec::new(),
        };

        order
            .iter()
            .filter_map(|id| tasks.get(id).cloned())
            .collect()
    }

    /// Updates the status of a download task.
    pub fn set_status(&self, id: &str, status: DownloadStatus) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        task.status = status;
        Ok(())
    }

    /// Updates the downloaded byte count for a task.
    pub fn set_progress(&self, id: &str, downloaded_bytes: u64) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        task.downloaded_bytes = downloaded_bytes;
        Ok(())
    }

    /// Marks a task as failed with an error message.
    pub fn set_failed(&self, id: &str, error: &str) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        task.status = DownloadStatus::Failed;
        task.error_message = Some(error.to_string());
        Ok(())
    }

    /// Pauses a download task.
    pub fn pause(&self, id: &str) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        if !task.can_pause() {
            return Err(format!(
                "Task {id} cannot be paused (status: {:?})",
                task.status
            ));
        }
        task.status = DownloadStatus::Paused;
        Ok(())
    }

    /// Resumes a paused download task.
    pub fn resume(&self, id: &str) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        if !task.can_resume() {
            return Err(format!(
                "Task {id} cannot be resumed (status: {:?})",
                task.status
            ));
        }
        task.status = DownloadStatus::Queued;
        Ok(())
    }

    /// Cancels a download task.
    pub fn cancel(&self, id: &str) -> Result<(), String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.get_mut(id).ok_or(format!("Task {id} not found"))?;
        if !task.can_cancel() {
            return Err(format!(
                "Task {id} cannot be cancelled (status: {:?})",
                task.status
            ));
        }
        task.status = DownloadStatus::Cancelled;
        Ok(())
    }

    /// Removes a task from the queue.
    pub fn remove(&self, id: &str) -> Result<DownloadTask, String> {
        let mut tasks = self.tasks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let task = tasks.remove(id).ok_or(format!("Task {id} not found"))?;
        drop(tasks);

        let mut order = self.order.lock().map_err(|e| format!("Lock error: {e}"))?;
        order.retain(|tid| tid != id);
        Ok(task)
    }

    /// Removes all terminal tasks (completed, failed, cancelled) from the queue.
    pub fn clear_finished(&self) -> usize {
        let terminal_ids: Vec<String> = {
            let tasks = match self.tasks.lock() {
                Ok(t) => t,
                Err(_) => return 0,
            };
            tasks
                .values()
                .filter(|t| t.is_terminal())
                .map(|t| t.id.clone())
                .collect()
        };

        let count = terminal_ids.len();
        for id in terminal_ids {
            let _ = self.remove(&id);
        }
        count
    }

    /// Returns a summary of the download queue.
    pub fn summary(&self) -> DownloadQueueSummary {
        let tasks = match self.tasks.lock() {
            Ok(t) => t,
            Err(_) => {
                return DownloadQueueSummary {
                    total: 0,
                    queued: 0,
                    downloading: 0,
                    paused: 0,
                    completed: 0,
                    failed: 0,
                    total_bytes: 0,
                    downloaded_bytes: 0,
                };
            }
        };

        let mut summary = DownloadQueueSummary {
            total: tasks.len(),
            queued: 0,
            downloading: 0,
            paused: 0,
            completed: 0,
            failed: 0,
            total_bytes: 0,
            downloaded_bytes: 0,
        };

        for task in tasks.values() {
            match task.status {
                DownloadStatus::Queued => summary.queued += 1,
                DownloadStatus::Downloading => summary.downloading += 1,
                DownloadStatus::Paused => summary.paused += 1,
                DownloadStatus::Completed => summary.completed += 1,
                DownloadStatus::Failed | DownloadStatus::Cancelled => summary.failed += 1,
            }
            summary.total_bytes += task.total_bytes;
            summary.downloaded_bytes += task.downloaded_bytes;
        }

        summary
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_task(id: &str) -> DownloadTask {
        DownloadTask {
            id: id.to_string(),
            game_id: "game-1".into(),
            game_name: "Test Game".into(),
            version_id: "v1".into(),
            url: "https://example.com/game.apk".into(),
            destination_path: "/tmp/game.apk".into(),
            status: DownloadStatus::Queued,
            total_bytes: 1000,
            downloaded_bytes: 0,
            error_message: None,
        }
    }

    #[test]
    fn test_download_task_new() {
        let task = DownloadTask::new(
            "game-1",
            "Test Game",
            "v1",
            "https://example.com/game.apk",
            "/tmp/game.apk",
            5000,
        );
        assert!(!task.id.is_empty());
        assert_eq!(task.status, DownloadStatus::Queued);
        assert_eq!(task.total_bytes, 5000);
        assert_eq!(task.downloaded_bytes, 0);
    }

    #[test]
    fn test_progress_percent() {
        let mut task = make_task("t1");
        assert_eq!(task.progress_percent(), 0.0);

        task.downloaded_bytes = 500;
        assert_eq!(task.progress_percent(), 50.0);

        task.downloaded_bytes = 1000;
        assert_eq!(task.progress_percent(), 100.0);

        task.total_bytes = 0;
        assert_eq!(task.progress_percent(), 0.0);
    }

    #[test]
    fn test_is_terminal() {
        let mut task = make_task("t1");
        assert!(!task.is_terminal());

        task.status = DownloadStatus::Completed;
        assert!(task.is_terminal());

        task.status = DownloadStatus::Failed;
        assert!(task.is_terminal());

        task.status = DownloadStatus::Cancelled;
        assert!(task.is_terminal());

        task.status = DownloadStatus::Downloading;
        assert!(!task.is_terminal());
    }

    #[test]
    fn test_can_pause_resume_cancel() {
        let mut task = make_task("t1");

        task.status = DownloadStatus::Queued;
        assert!(task.can_pause());
        assert!(!task.can_resume());
        assert!(task.can_cancel());

        task.status = DownloadStatus::Downloading;
        assert!(task.can_pause());
        assert!(!task.can_resume());
        assert!(task.can_cancel());

        task.status = DownloadStatus::Paused;
        assert!(!task.can_pause());
        assert!(task.can_resume());
        assert!(task.can_cancel());

        task.status = DownloadStatus::Completed;
        assert!(!task.can_pause());
        assert!(!task.can_resume());
        assert!(!task.can_cancel());
    }

    #[test]
    fn test_manager_enqueue_and_get() {
        let manager = DownloadManager::new();
        let task = make_task("t1");
        let id = manager.enqueue(task).expect("Failed to enqueue");
        assert_eq!(id, "t1");

        let retrieved = manager.get("t1").expect("Task not found");
        assert_eq!(retrieved.id, "t1");
        assert_eq!(retrieved.game_name, "Test Game");
    }

    #[test]
    fn test_manager_enqueue_duplicate() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).expect("Failed to enqueue");
        let result = manager.enqueue(make_task("t1"));
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_list_order() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager.enqueue(make_task("t2")).unwrap();
        manager.enqueue(make_task("t3")).unwrap();

        let tasks = manager.list();
        assert_eq!(tasks.len(), 3);
        assert_eq!(tasks[0].id, "t1");
        assert_eq!(tasks[1].id, "t2");
        assert_eq!(tasks[2].id, "t3");
    }

    #[test]
    fn test_manager_set_status() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();

        manager
            .set_status("t1", DownloadStatus::Downloading)
            .expect("Failed to set status");
        let task = manager.get("t1").unwrap();
        assert_eq!(task.status, DownloadStatus::Downloading);
    }

    #[test]
    fn test_manager_set_progress() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();

        manager
            .set_progress("t1", 750)
            .expect("Failed to set progress");
        let task = manager.get("t1").unwrap();
        assert_eq!(task.downloaded_bytes, 750);
        assert_eq!(task.progress_percent(), 75.0);
    }

    #[test]
    fn test_manager_pause_resume() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager
            .set_status("t1", DownloadStatus::Downloading)
            .unwrap();

        manager.pause("t1").expect("Failed to pause");
        assert_eq!(manager.get("t1").unwrap().status, DownloadStatus::Paused);

        manager.resume("t1").expect("Failed to resume");
        assert_eq!(manager.get("t1").unwrap().status, DownloadStatus::Queued);
    }

    #[test]
    fn test_manager_pause_invalid() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager.set_status("t1", DownloadStatus::Completed).unwrap();

        assert!(manager.pause("t1").is_err());
    }

    #[test]
    fn test_manager_resume_invalid() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();

        // Cannot resume a task that is not paused
        assert!(manager.resume("t1").is_err());
    }

    #[test]
    fn test_manager_cancel() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();

        manager.cancel("t1").expect("Failed to cancel");
        assert_eq!(manager.get("t1").unwrap().status, DownloadStatus::Cancelled);
    }

    #[test]
    fn test_manager_set_failed() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();

        manager
            .set_failed("t1", "Network timeout")
            .expect("Failed to set failed");
        let task = manager.get("t1").unwrap();
        assert_eq!(task.status, DownloadStatus::Failed);
        assert_eq!(task.error_message, Some("Network timeout".into()));
    }

    #[test]
    fn test_manager_remove() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager.enqueue(make_task("t2")).unwrap();

        let removed = manager.remove("t1").expect("Failed to remove");
        assert_eq!(removed.id, "t1");
        assert!(manager.get("t1").is_none());
        assert_eq!(manager.list().len(), 1);
    }

    #[test]
    fn test_manager_clear_finished() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager.enqueue(make_task("t2")).unwrap();
        manager.enqueue(make_task("t3")).unwrap();

        manager.set_status("t1", DownloadStatus::Completed).unwrap();
        manager.set_status("t2", DownloadStatus::Failed).unwrap();
        // t3 stays queued

        let cleared = manager.clear_finished();
        assert_eq!(cleared, 2);
        assert_eq!(manager.list().len(), 1);
        assert_eq!(manager.list()[0].id, "t3");
    }

    #[test]
    fn test_manager_summary() {
        let manager = DownloadManager::new();
        manager.enqueue(make_task("t1")).unwrap();
        manager.enqueue(make_task("t2")).unwrap();
        manager.enqueue(make_task("t3")).unwrap();

        manager
            .set_status("t1", DownloadStatus::Downloading)
            .unwrap();
        manager.set_progress("t1", 500).unwrap();
        manager.set_status("t2", DownloadStatus::Completed).unwrap();
        manager.set_progress("t2", 1000).unwrap();
        manager.pause("t3").unwrap();

        let summary = manager.summary();
        assert_eq!(summary.total, 3);
        assert_eq!(summary.downloading, 1);
        assert_eq!(summary.completed, 1);
        assert_eq!(summary.paused, 1);
        assert_eq!(summary.total_bytes, 3000);
        assert_eq!(summary.downloaded_bytes, 1500);
    }

    #[test]
    fn test_manager_not_found() {
        let manager = DownloadManager::new();
        assert!(manager.get("nonexistent").is_none());
        assert!(
            manager
                .set_status("nonexistent", DownloadStatus::Failed)
                .is_err()
        );
        assert!(manager.pause("nonexistent").is_err());
        assert!(manager.remove("nonexistent").is_err());
    }

    #[test]
    fn test_download_status_serialization() {
        assert_eq!(
            serde_json::to_string(&DownloadStatus::Queued).unwrap(),
            "\"queued\""
        );
        assert_eq!(
            serde_json::to_string(&DownloadStatus::Downloading).unwrap(),
            "\"downloading\""
        );
        assert_eq!(
            serde_json::to_string(&DownloadStatus::Completed).unwrap(),
            "\"completed\""
        );
    }

    #[test]
    fn test_download_task_serialization() {
        let task = make_task("t1");
        let json = serde_json::to_string(&task).expect("Failed to serialize");
        assert!(json.contains("gameId"));
        assert!(json.contains("gameName"));
        assert!(json.contains("versionId"));
        assert!(json.contains("totalBytes"));
        assert!(json.contains("downloadedBytes"));

        let deserialized: DownloadTask =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.id, "t1");
        assert_eq!(deserialized.total_bytes, 1000);
    }

    #[test]
    fn test_queue_summary_serialization() {
        let summary = DownloadQueueSummary {
            total: 5,
            queued: 2,
            downloading: 1,
            paused: 1,
            completed: 1,
            failed: 0,
            total_bytes: 10000,
            downloaded_bytes: 5000,
        };

        let json = serde_json::to_string(&summary).expect("Failed to serialize");
        assert!(json.contains("totalBytes"));
        assert!(json.contains("downloadedBytes"));
    }
}
