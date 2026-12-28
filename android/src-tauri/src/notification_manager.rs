use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// Type of notification.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NotificationType {
    DownloadCompleted,
    DownloadFailed,
    UpdateAvailable,
    SaveSyncConflict,
    SaveSyncCompleted,
    General,
}

/// A notification to be displayed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Notification {
    pub id: String,
    pub notification_type: NotificationType,
    pub title: String,
    pub body: String,
    pub created_at: i64,
    pub read: bool,
    pub data: Option<serde_json::Value>,
}

impl Notification {
    pub fn new(notification_type: NotificationType, title: &str, body: &str) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            notification_type,
            title: title.to_string(),
            body: body.to_string(),
            created_at: current_timestamp(),
            read: false,
            data: None,
        }
    }

    #[allow(dead_code)]
    pub fn with_data(mut self, data: serde_json::Value) -> Self {
        self.data = Some(data);
        self
    }

    pub fn mark_read(&mut self) {
        self.read = true;
    }
}

/// Thread-safe notification manager.
///
/// On Android, notifications are displayed via the system NotificationManager
/// using the JNI bridge in `android::notification_bridge`.
/// This module manages the notification queue and state.
pub struct NotificationManager {
    notifications: Arc<Mutex<HashMap<String, Notification>>>,
    order: Arc<Mutex<Vec<String>>>,
    max_notifications: usize,
    /// Maps notification IDs to system notification IDs for dismissal.
    system_ids: Arc<Mutex<HashMap<String, i32>>>,
    /// Counter for generating system notification IDs.
    next_system_id: Arc<Mutex<i32>>,
}

impl Default for NotificationManager {
    fn default() -> Self {
        Self::new()
    }
}

impl NotificationManager {
    pub fn new() -> Self {
        Self {
            notifications: Arc::new(Mutex::new(HashMap::new())),
            order: Arc::new(Mutex::new(Vec::new())),
            max_notifications: 50,
            system_ids: Arc::new(Mutex::new(HashMap::new())),
            next_system_id: Arc::new(Mutex::new(1)),
        }
    }

    /// Adds a notification to the queue and displays it as a system notification.
    pub fn notify(&self, notification: Notification) -> String {
        let id = notification.id.clone();

        {
            let mut notifications = self.notifications.lock().unwrap_or_else(|e| e.into_inner());
            notifications.insert(id.clone(), notification.clone());
        }

        {
            let mut order = self.order.lock().unwrap_or_else(|e| e.into_inner());
            order.push(id.clone());

            // Trim old notifications if over limit
            while order.len() > self.max_notifications {
                if let Some(oldest_id) = order.first().cloned() {
                    order.remove(0);
                    if let Ok(mut notifications) = self.notifications.lock() {
                        notifications.remove(&oldest_id);
                    }
                    if let Ok(mut system_ids) = self.system_ids.lock() {
                        system_ids.remove(&oldest_id);
                    }
                } else {
                    break;
                }
            }
        }

        // Display as system notification on Android
        self.show_system_notification(&id, &notification);

        id
    }

    /// Displays a notification via the system NotificationManager (Android only).
    fn show_system_notification(&self, id: &str, notification: &Notification) {
        // Generate a system notification ID
        let system_id = {
            let mut counter = match self.next_system_id.lock() {
                Ok(c) => c,
                Err(_) => return,
            };
            let id_val = *counter;
            *counter += 1;
            id_val
        };

        let (channel_id, channel_name) = match notification.notification_type {
            NotificationType::DownloadCompleted | NotificationType::DownloadFailed => {
                ("downloads", "Downloads")
            }
            NotificationType::UpdateAvailable => ("updates", "Updates"),
            NotificationType::SaveSyncConflict | NotificationType::SaveSyncCompleted => {
                ("cloud_saves", "Cloud Saves")
            }
            NotificationType::General => ("general", "General"),
        };

        let result = crate::android::notification_bridge::show_notification(
            channel_id,
            channel_name,
            &notification.title,
            &notification.body,
            system_id,
        );

        if result.success {
            if let Ok(mut system_ids) = self.system_ids.lock() {
                system_ids.insert(id.to_string(), system_id);
            }
        }
    }

    /// Creates and queues a download completed notification.
    pub fn notify_download_completed(&self, game_name: &str) -> String {
        self.notify(Notification::new(
            NotificationType::DownloadCompleted,
            "Download Complete",
            &format!("{game_name} is ready to install"),
        ))
    }

    /// Creates and queues a download failed notification.
    #[allow(dead_code)]
    pub fn notify_download_failed(&self, game_name: &str, error: &str) -> String {
        self.notify(Notification::new(
            NotificationType::DownloadFailed,
            "Download Failed",
            &format!("{game_name}: {error}"),
        ))
    }

    /// Creates and queues an update available notification.
    pub fn notify_update_available(&self, game_name: &str, version: &str) -> String {
        self.notify(Notification::new(
            NotificationType::UpdateAvailable,
            "Update Available",
            &format!("{game_name} {version} is available"),
        ))
    }

    /// Creates and queues a save sync conflict notification.
    #[allow(dead_code)]
    pub fn notify_save_conflict(&self, game_name: &str, slot_index: u32) -> String {
        self.notify(Notification::new(
            NotificationType::SaveSyncConflict,
            "Save Conflict",
            &format!("{game_name} save slot {slot_index} has a conflict"),
        ))
    }

    /// Gets a notification by ID.
    #[allow(dead_code)]
    pub fn get(&self, id: &str) -> Option<Notification> {
        self.notifications.lock().ok()?.get(id).cloned()
    }

    /// Lists all notifications in order (newest first).
    pub fn list(&self) -> Vec<Notification> {
        let order = match self.order.lock() {
            Ok(o) => o,
            Err(_) => return Vec::new(),
        };
        let notifications = match self.notifications.lock() {
            Ok(n) => n,
            Err(_) => return Vec::new(),
        };

        order
            .iter()
            .rev()
            .filter_map(|id| notifications.get(id).cloned())
            .collect()
    }

    /// Lists unread notifications.
    pub fn list_unread(&self) -> Vec<Notification> {
        self.list().into_iter().filter(|n| !n.read).collect()
    }

    /// Returns the count of unread notifications.
    pub fn unread_count(&self) -> usize {
        self.notifications
            .lock()
            .map(|n| n.values().filter(|notif| !notif.read).count())
            .unwrap_or(0)
    }

    /// Marks a notification as read.
    pub fn mark_read(&self, id: &str) -> Result<(), String> {
        let mut notifications = self
            .notifications
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let notification = notifications
            .get_mut(id)
            .ok_or(format!("Notification {id} not found"))?;
        notification.mark_read();
        Ok(())
    }

    /// Marks all notifications as read.
    pub fn mark_all_read(&self) {
        if let Ok(mut notifications) = self.notifications.lock() {
            for notification in notifications.values_mut() {
                notification.mark_read();
            }
        }
    }

    /// Dismisses (removes) a notification.
    pub fn dismiss(&self, id: &str) -> Result<(), String> {
        // Dismiss the system notification if it was displayed
        let system_id = {
            let mut system_ids = self
                .system_ids
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            system_ids.remove(id)
        };
        if let Some(sys_id) = system_id {
            let _ = crate::android::notification_bridge::dismiss_notification(sys_id);
        }

        {
            let mut notifications = self
                .notifications
                .lock()
                .map_err(|e| format!("Lock error: {e}"))?;
            notifications
                .remove(id)
                .ok_or(format!("Notification {id} not found"))?;
        }

        if let Ok(mut order) = self.order.lock() {
            order.retain(|nid| nid != id);
        }
        Ok(())
    }

    /// Clears all notifications.
    pub fn clear_all(&self) {
        // Dismiss all system notifications
        if let Ok(mut system_ids) = self.system_ids.lock() {
            for (_, sys_id) in system_ids.drain() {
                let _ = crate::android::notification_bridge::dismiss_notification(sys_id);
            }
        }

        if let Ok(mut notifications) = self.notifications.lock() {
            notifications.clear();
        }
        if let Ok(mut order) = self.order.lock() {
            order.clear();
        }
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
    fn test_notification_new() {
        let notification = Notification::new(
            NotificationType::DownloadCompleted,
            "Download Complete",
            "Game is ready",
        );
        assert!(!notification.id.is_empty());
        assert_eq!(
            notification.notification_type,
            NotificationType::DownloadCompleted
        );
        assert_eq!(notification.title, "Download Complete");
        assert!(!notification.read);
        assert!(notification.created_at > 0);
    }

    #[test]
    fn test_notification_with_data() {
        let notification =
            Notification::new(NotificationType::UpdateAvailable, "Update", "New version")
                .with_data(serde_json::json!({ "versionCode": 42 }));

        assert!(notification.data.is_some());
        assert_eq!(notification.data.unwrap()["versionCode"], 42);
    }

    #[test]
    fn test_notification_mark_read() {
        let mut notification = Notification::new(NotificationType::General, "Title", "Body");
        assert!(!notification.read);
        notification.mark_read();
        assert!(notification.read);
    }

    #[test]
    fn test_manager_notify_and_get() {
        let manager = NotificationManager::new();
        let id = manager.notify(Notification::new(
            NotificationType::General,
            "Test",
            "Test body",
        ));

        let notification = manager.get(&id).expect("Notification not found");
        assert_eq!(notification.title, "Test");
    }

    #[test]
    fn test_manager_notify_download_completed() {
        let manager = NotificationManager::new();
        let id = manager.notify_download_completed("Test Game");

        let notification = manager.get(&id).unwrap();
        assert_eq!(
            notification.notification_type,
            NotificationType::DownloadCompleted
        );
        assert!(notification.body.contains("Test Game"));
    }

    #[test]
    fn test_manager_notify_download_failed() {
        let manager = NotificationManager::new();
        let id = manager.notify_download_failed("Test Game", "Network error");

        let notification = manager.get(&id).unwrap();
        assert_eq!(
            notification.notification_type,
            NotificationType::DownloadFailed
        );
        assert!(notification.body.contains("Network error"));
    }

    #[test]
    fn test_manager_notify_update_available() {
        let manager = NotificationManager::new();
        let id = manager.notify_update_available("Test Game", "2.0.0");

        let notification = manager.get(&id).unwrap();
        assert_eq!(
            notification.notification_type,
            NotificationType::UpdateAvailable
        );
        assert!(notification.body.contains("2.0.0"));
    }

    #[test]
    fn test_manager_notify_save_conflict() {
        let manager = NotificationManager::new();
        let id = manager.notify_save_conflict("Test Game", 3);

        let notification = manager.get(&id).unwrap();
        assert_eq!(
            notification.notification_type,
            NotificationType::SaveSyncConflict
        );
        assert!(notification.body.contains("slot 3"));
    }

    #[test]
    fn test_manager_list_order() {
        let manager = NotificationManager::new();
        manager.notify(Notification::new(NotificationType::General, "First", "1"));
        manager.notify(Notification::new(NotificationType::General, "Second", "2"));
        manager.notify(Notification::new(NotificationType::General, "Third", "3"));

        let list = manager.list();
        assert_eq!(list.len(), 3);
        // Newest first
        assert_eq!(list[0].title, "Third");
        assert_eq!(list[1].title, "Second");
        assert_eq!(list[2].title, "First");
    }

    #[test]
    fn test_manager_unread_count() {
        let manager = NotificationManager::new();
        assert_eq!(manager.unread_count(), 0);

        let id1 = manager.notify(Notification::new(NotificationType::General, "A", "a"));
        manager.notify(Notification::new(NotificationType::General, "B", "b"));
        assert_eq!(manager.unread_count(), 2);

        manager.mark_read(&id1).unwrap();
        assert_eq!(manager.unread_count(), 1);
    }

    #[test]
    fn test_manager_list_unread() {
        let manager = NotificationManager::new();
        let id1 = manager.notify(Notification::new(NotificationType::General, "A", "a"));
        manager.notify(Notification::new(NotificationType::General, "B", "b"));

        manager.mark_read(&id1).unwrap();

        let unread = manager.list_unread();
        assert_eq!(unread.len(), 1);
        assert_eq!(unread[0].title, "B");
    }

    #[test]
    fn test_manager_mark_all_read() {
        let manager = NotificationManager::new();
        manager.notify(Notification::new(NotificationType::General, "A", "a"));
        manager.notify(Notification::new(NotificationType::General, "B", "b"));

        manager.mark_all_read();
        assert_eq!(manager.unread_count(), 0);
    }

    #[test]
    fn test_manager_dismiss() {
        let manager = NotificationManager::new();
        let id = manager.notify(Notification::new(NotificationType::General, "A", "a"));

        manager.dismiss(&id).expect("Failed to dismiss");
        assert!(manager.get(&id).is_none());
        assert_eq!(manager.list().len(), 0);
    }

    #[test]
    fn test_manager_dismiss_not_found() {
        let manager = NotificationManager::new();
        assert!(manager.dismiss("nonexistent").is_err());
    }

    #[test]
    fn test_manager_clear_all() {
        let manager = NotificationManager::new();
        manager.notify(Notification::new(NotificationType::General, "A", "a"));
        manager.notify(Notification::new(NotificationType::General, "B", "b"));

        manager.clear_all();
        assert_eq!(manager.list().len(), 0);
        assert_eq!(manager.unread_count(), 0);
    }

    #[test]
    fn test_manager_max_notifications() {
        let manager = NotificationManager::new();

        for i in 0..60 {
            manager.notify(Notification::new(
                NotificationType::General,
                &format!("Notif {i}"),
                "body",
            ));
        }

        // Should be capped at max_notifications (50)
        assert!(manager.list().len() <= 50);
    }

    #[test]
    fn test_notification_type_serialization() {
        assert_eq!(
            serde_json::to_string(&NotificationType::DownloadCompleted).unwrap(),
            "\"downloadCompleted\""
        );
        assert_eq!(
            serde_json::to_string(&NotificationType::UpdateAvailable).unwrap(),
            "\"updateAvailable\""
        );
        assert_eq!(
            serde_json::to_string(&NotificationType::SaveSyncConflict).unwrap(),
            "\"saveSyncConflict\""
        );
    }

    #[test]
    fn test_notification_serialization() {
        let notification = Notification::new(
            NotificationType::DownloadCompleted,
            "Download Complete",
            "Game is ready",
        );

        let json = serde_json::to_string(&notification).expect("Failed to serialize");
        assert!(json.contains("notificationType"));
        assert!(json.contains("downloadCompleted"));
        assert!(json.contains("createdAt"));

        let deserialized: Notification =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.title, "Download Complete");
    }
}
