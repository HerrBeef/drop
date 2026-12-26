use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

/// Maximum number of pending shared APKs to keep.
const MAX_PENDING_SHARES: usize = 10;

/// Returns the current Unix timestamp in milliseconds.
fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Status of a shared APK.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShareStatus {
    /// Recently received, awaiting user confirmation
    Pending,
    /// Being processed (parsing metadata, copying file)
    Processing,
    /// Ready to be added to Headwater
    Ready,
    /// Failed to process
    Error,
    /// Confirmed and added to download queue
    Confirmed,
    /// Dismissed by user
    Dismissed,
}

/// Represents an APK/file received via Android share intent.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedApk {
    /// Unique identifier for this shared item
    pub id: String,
    /// Original file name
    pub file_name: String,
    /// Path to the file in app's cache/storage
    pub file_path: String,
    /// File size in bytes
    pub file_size: u64,
    /// MIME type from the share intent
    pub mime_type: String,
    /// Detected file type (apk, xapk, apkm, etc.)
    pub file_type: String,
    /// Unix timestamp when received
    pub received_at: i64,
    /// Current processing status
    pub status: ShareStatus,
    /// Parsed APK metadata (if available)
    pub package_name: Option<String>,
    pub version_code: Option<i64>,
    pub version_name: Option<String>,
    pub app_label: Option<String>,
    /// Error message if status is Error
    pub error: Option<String>,
}

impl SharedApk {
    pub fn new(
        file_name: &str,
        file_path: &str,
        file_size: u64,
        mime_type: &str,
        file_type: &str,
    ) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            file_name: file_name.to_string(),
            file_path: file_path.to_string(),
            file_size,
            mime_type: mime_type.to_string(),
            file_type: file_type.to_string(),
            received_at: now_millis(),
            status: ShareStatus::Pending,
            package_name: None,
            version_code: None,
            version_name: None,
            app_label: None,
            error: None,
        }
    }

    /// Check if this share is still actionable (pending or ready).
    pub fn is_actionable(&self) -> bool {
        matches!(self.status, ShareStatus::Pending | ShareStatus::Ready)
    }

    /// Check if this share is in a terminal state.
    pub fn is_terminal(&self) -> bool {
        matches!(
            self.status,
            ShareStatus::Confirmed | ShareStatus::Dismissed | ShareStatus::Error
        )
    }
}

/// Manages shared APKs received via Android share intents.
#[derive(Debug, Default)]
pub struct ShareTargetManager {
    shares: HashMap<String, SharedApk>,
    order: Vec<String>,
}

impl ShareTargetManager {
    pub fn new() -> Self {
        Self {
            shares: HashMap::new(),
            order: Vec::new(),
        }
    }

    /// Add a new shared APK. Returns the created SharedApk.
    pub fn add(&mut self, apk: SharedApk) -> SharedApk {
        // Enforce max pending limit
        if self.order.len() >= MAX_PENDING_SHARES {
            // Remove oldest terminal entries first, then oldest overall
            if let Some(oldest_terminal) = self
                .order
                .iter()
                .find(|id| self.shares.get(*id).is_some_and(|s| s.is_terminal()))
                .cloned()
            {
                self.remove(&oldest_terminal);
            } else if let Some(oldest) = self.order.first().cloned() {
                self.remove(&oldest);
            }
        }

        let id = apk.id.clone();
        self.order.push(id.clone());
        self.shares.insert(id, apk.clone());
        apk
    }

    /// Get a shared APK by ID.
    pub fn get(&self, id: &str) -> Option<&SharedApk> {
        self.shares.get(id)
    }

    /// List all shared APKs, newest first.
    pub fn list(&self) -> Vec<SharedApk> {
        self.order
            .iter()
            .rev()
            .filter_map(|id| self.shares.get(id).cloned())
            .collect()
    }

    /// List only pending (actionable) shared APKs.
    pub fn list_pending(&self) -> Vec<SharedApk> {
        self.list()
            .into_iter()
            .filter(|s| s.is_actionable())
            .collect()
    }

    /// Count of actionable (pending/ready) shares.
    pub fn pending_count(&self) -> usize {
        self.shares.values().filter(|s| s.is_actionable()).count()
    }

    /// Total count of all shares.
    pub fn count(&self) -> usize {
        self.shares.len()
    }

    /// Set metadata on a shared APK (after parsing).
    pub fn set_metadata(
        &mut self,
        id: &str,
        package_name: &str,
        version_code: i64,
        version_name: &str,
        app_label: &str,
    ) -> Result<(), String> {
        let apk = self
            .shares
            .get_mut(id)
            .ok_or_else(|| format!("Shared APK not found: {id}"))?;
        apk.package_name = Some(package_name.to_string());
        apk.version_code = Some(version_code);
        apk.version_name = Some(version_name.to_string());
        apk.app_label = Some(app_label.to_string());
        apk.status = ShareStatus::Ready;
        Ok(())
    }

    /// Set error on a shared APK.
    pub fn set_error(&mut self, id: &str, error: &str) -> Result<(), String> {
        let apk = self
            .shares
            .get_mut(id)
            .ok_or_else(|| format!("Shared APK not found: {id}"))?;
        apk.status = ShareStatus::Error;
        apk.error = Some(error.to_string());
        Ok(())
    }

    /// Confirm a shared APK (mark as confirmed).
    pub fn confirm(&mut self, id: &str) -> Result<SharedApk, String> {
        let apk = self
            .shares
            .get_mut(id)
            .ok_or_else(|| format!("Shared APK not found: {id}"))?;
        if !apk.is_actionable() {
            return Err(format!("Shared APK {id} is not actionable"));
        }
        apk.status = ShareStatus::Confirmed;
        Ok(apk.clone())
    }

    /// Dismiss a shared APK.
    pub fn dismiss(&mut self, id: &str) -> Result<SharedApk, String> {
        let apk = self
            .shares
            .get_mut(id)
            .ok_or_else(|| format!("Shared APK not found: {id}"))?;
        apk.status = ShareStatus::Dismissed;
        Ok(apk.clone())
    }

    /// Remove a shared APK entirely.
    pub fn remove(&mut self, id: &str) -> Option<SharedApk> {
        self.order.retain(|x| x != id);
        self.shares.remove(id)
    }

    /// Clear all terminal (confirmed/dismissed/error) shares.
    pub fn clear_terminal(&mut self) -> usize {
        let terminal_ids: Vec<String> = self
            .shares
            .iter()
            .filter(|(_, s)| s.is_terminal())
            .map(|(id, _)| id.clone())
            .collect();
        let count = terminal_ids.len();
        for id in terminal_ids {
            self.remove(&id);
        }
        count
    }

    /// Clear all shares.
    pub fn clear_all(&mut self) -> usize {
        let count = self.shares.len();
        self.shares.clear();
        self.order.clear();
        count
    }
}

/// Detect the file type from a MIME type or file extension.
pub fn detect_file_type(mime_type: &str, file_name: &str) -> String {
    // First try MIME type
    match mime_type {
        "application/vnd.android.package-archive" => return "apk".to_string(),
        "application/zip" => {
            // Could be XAPK/APKM — check extension
            let ext = file_name.rsplit('.').next().unwrap_or("").to_lowercase();
            if matches!(ext.as_str(), "xapk" | "apkm" | "apks") {
                return ext;
            }
        }
        _ => {}
    }

    // Fall back to file extension
    let ext = file_name.rsplit('.').next().unwrap_or("").to_lowercase();
    match ext.as_str() {
        "apk" | "xapk" | "apkm" | "apks" | "aab" => ext,
        _ => "unknown".to_string(),
    }
}

/// Check if a MIME type is a supported APK format.
pub fn is_supported_mime_type(mime_type: &str) -> bool {
    matches!(
        mime_type,
        "application/vnd.android.package-archive" | "application/zip" | "application/octet-stream"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_shared_apk(name: &str) -> SharedApk {
        SharedApk::new(
            name,
            "/cache/shared/app.apk",
            1024000,
            "application/vnd.android.package-archive",
            "apk",
        )
    }

    #[test]
    fn test_shared_apk_new() {
        let apk = make_shared_apk("test.apk");
        assert_eq!(apk.file_name, "test.apk");
        assert_eq!(apk.status, ShareStatus::Pending);
        assert!(apk.is_actionable());
        assert!(!apk.is_terminal());
        assert!(apk.package_name.is_none());
    }

    #[test]
    fn test_share_status_transitions() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));
        let id = apk.id.clone();

        // Pending -> Ready
        manager
            .set_metadata(&id, "com.example.app", 1, "1.0.0", "Test App")
            .expect("set_metadata failed");
        let apk = manager.get(&id).expect("get failed");
        assert_eq!(apk.status, ShareStatus::Ready);
        assert_eq!(apk.package_name.as_deref(), Some("com.example.app"));

        // Ready -> Confirmed
        manager.confirm(&id).expect("confirm failed");
        let apk = manager.get(&id).expect("get failed");
        assert_eq!(apk.status, ShareStatus::Confirmed);
        assert!(apk.is_terminal());
    }

    #[test]
    fn test_manager_add_and_get() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));
        assert_eq!(manager.count(), 1);

        let fetched = manager.get(&apk.id);
        assert!(fetched.is_some());
        assert_eq!(fetched.expect("get failed").file_name, "app.apk");
    }

    #[test]
    fn test_manager_list_pending() {
        let mut manager = ShareTargetManager::new();
        let apk1 = manager.add(make_shared_apk("app1.apk"));
        let apk2 = manager.add(make_shared_apk("app2.apk"));

        // Confirm one
        manager.confirm(&apk1.id).expect("confirm failed");

        let pending = manager.list_pending();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, apk2.id);
    }

    #[test]
    fn test_manager_pending_count() {
        let mut manager = ShareTargetManager::new();
        assert_eq!(manager.pending_count(), 0);

        let apk1 = manager.add(make_shared_apk("app1.apk"));
        manager.add(make_shared_apk("app2.apk"));
        assert_eq!(manager.pending_count(), 2);

        manager.dismiss(&apk1.id).expect("dismiss failed");
        assert_eq!(manager.pending_count(), 1);
    }

    #[test]
    fn test_manager_dismiss() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));

        manager.dismiss(&apk.id).expect("dismiss failed");
        let fetched = manager.get(&apk.id).expect("get failed");
        assert_eq!(fetched.status, ShareStatus::Dismissed);
        assert!(fetched.is_terminal());
    }

    #[test]
    fn test_manager_confirm_not_actionable() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));
        manager.dismiss(&apk.id).expect("dismiss failed");

        let result = manager.confirm(&apk.id);
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_set_error() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));

        manager
            .set_error(&apk.id, "Failed to parse APK")
            .expect("set_error failed");
        let fetched = manager.get(&apk.id).expect("get failed");
        assert_eq!(fetched.status, ShareStatus::Error);
        assert_eq!(fetched.error.as_deref(), Some("Failed to parse APK"));
    }

    #[test]
    fn test_manager_remove() {
        let mut manager = ShareTargetManager::new();
        let apk = manager.add(make_shared_apk("app.apk"));
        assert_eq!(manager.count(), 1);

        let removed = manager.remove(&apk.id);
        assert!(removed.is_some());
        assert_eq!(manager.count(), 0);
    }

    #[test]
    fn test_manager_clear_terminal() {
        let mut manager = ShareTargetManager::new();
        let apk1 = manager.add(make_shared_apk("app1.apk"));
        let _apk2 = manager.add(make_shared_apk("app2.apk"));
        let apk3 = manager.add(make_shared_apk("app3.apk"));

        manager.confirm(&apk1.id).expect("confirm failed");
        manager.dismiss(&apk3.id).expect("dismiss failed");

        let cleared = manager.clear_terminal();
        assert_eq!(cleared, 2);
        assert_eq!(manager.count(), 1);
        assert_eq!(manager.pending_count(), 1);
    }

    #[test]
    fn test_manager_clear_all() {
        let mut manager = ShareTargetManager::new();
        manager.add(make_shared_apk("app1.apk"));
        manager.add(make_shared_apk("app2.apk"));
        assert_eq!(manager.count(), 2);

        let cleared = manager.clear_all();
        assert_eq!(cleared, 2);
        assert_eq!(manager.count(), 0);
    }

    #[test]
    fn test_manager_max_pending() {
        let mut manager = ShareTargetManager::new();
        for i in 0..15 {
            manager.add(make_shared_apk(&format!("app{i}.apk")));
        }
        // Should be capped at MAX_PENDING_SHARES
        assert!(manager.count() <= MAX_PENDING_SHARES);
    }

    #[test]
    fn test_manager_list_order() {
        let mut manager = ShareTargetManager::new();
        let apk1 = manager.add(make_shared_apk("first.apk"));
        let apk2 = manager.add(make_shared_apk("second.apk"));

        let list = manager.list();
        assert_eq!(list.len(), 2);
        // Newest first
        assert_eq!(list[0].id, apk2.id);
        assert_eq!(list[1].id, apk1.id);
    }

    #[test]
    fn test_detect_file_type_from_mime() {
        assert_eq!(
            detect_file_type("application/vnd.android.package-archive", "app.apk"),
            "apk"
        );
        assert_eq!(detect_file_type("application/zip", "app.xapk"), "xapk");
        assert_eq!(detect_file_type("application/zip", "app.apkm"), "apkm");
    }

    #[test]
    fn test_detect_file_type_from_extension() {
        assert_eq!(
            detect_file_type("application/octet-stream", "app.apk"),
            "apk"
        );
        assert_eq!(detect_file_type("", "app.xapk"), "xapk");
        assert_eq!(detect_file_type("", "app.aab"), "aab");
        assert_eq!(detect_file_type("", "app.txt"), "unknown");
    }

    #[test]
    fn test_is_supported_mime_type() {
        assert!(is_supported_mime_type(
            "application/vnd.android.package-archive"
        ));
        assert!(is_supported_mime_type("application/zip"));
        assert!(is_supported_mime_type("application/octet-stream"));
        assert!(!is_supported_mime_type("text/plain"));
        assert!(!is_supported_mime_type("image/png"));
    }

    #[test]
    fn test_shared_apk_serialization() {
        let apk = make_shared_apk("test.apk");
        let json = serde_json::to_string(&apk).expect("serialize");
        assert!(json.contains("fileName"));
        assert!(json.contains("filePath"));
        assert!(json.contains("mimeType"));
        assert!(json.contains("pending"));

        let deserialized: SharedApk = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.file_name, "test.apk");
        assert_eq!(deserialized.status, ShareStatus::Pending);
    }

    #[test]
    fn test_get_nonexistent() {
        let manager = ShareTargetManager::new();
        assert!(manager.get("nonexistent").is_none());
    }

    #[test]
    fn test_set_metadata_nonexistent() {
        let mut manager = ShareTargetManager::new();
        let result = manager.set_metadata("nonexistent", "com.example.app", 1, "1.0.0", "Test");
        assert!(result.is_err());
    }
}
