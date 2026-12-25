use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// A downloaded APK waiting to be installed.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedApk {
    pub id: String,
    pub game_id: String,
    pub package_name: String,
    pub name: String,
    pub version_code: i64,
    pub version_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub downloaded_at: i64,
    pub file_type: ApkFileType,
    pub checksum: Option<String>,
}

/// APK file type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ApkFileType {
    Apk,
    Xapk,
    Apkm,
    Apks,
    Aab,
}

impl ApkFileType {
    /// Returns true if this is a split APK format.
    #[allow(dead_code)]
    pub fn is_split(&self) -> bool {
        matches!(self, Self::Xapk | Self::Apkm | Self::Apks)
    }

    /// Returns the file extension.
    #[allow(dead_code)]
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Apk => "apk",
            Self::Xapk => "xapk",
            Self::Apkm => "apkm",
            Self::Apks => "apks",
            Self::Aab => "aab",
        }
    }

    /// Parses from a file extension.
    pub fn from_extension(ext: &str) -> Option<Self> {
        match ext.to_lowercase().as_str() {
            "apk" => Some(Self::Apk),
            "xapk" => Some(Self::Xapk),
            "apkm" => Some(Self::Apkm),
            "apks" => Some(Self::Apks),
            "aab" => Some(Self::Aab),
            _ => None,
        }
    }
}

impl DownloadedApk {
    #[allow(dead_code, clippy::too_many_arguments)]
    pub fn new(
        game_id: &str,
        package_name: &str,
        name: &str,
        version_code: i64,
        version_name: &str,
        file_path: &str,
        size_bytes: u64,
        file_type: ApkFileType,
    ) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            game_id: game_id.to_string(),
            package_name: package_name.to_string(),
            name: name.to_string(),
            version_code,
            version_name: version_name.to_string(),
            file_path: file_path.to_string(),
            size_bytes,
            downloaded_at: current_timestamp(),
            file_type,
            checksum: None,
        }
    }

    /// Returns true if this is a split APK that needs special handling.
    #[allow(dead_code)]
    pub fn needs_split_install(&self) -> bool {
        self.file_type.is_split()
    }
}

/// Storage summary for downloaded APKs.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedApkStorageSummary {
    pub total_count: usize,
    pub total_size_bytes: u64,
    pub oldest_downloaded_at: Option<i64>,
    pub newest_downloaded_at: Option<i64>,
}

/// Thread-safe store for downloaded APKs awaiting installation.
pub struct DownloadedApkStore {
    apks: Arc<Mutex<HashMap<String, DownloadedApk>>>,
    max_total_size_bytes: u64,
}

impl DownloadedApkStore {
    /// Creates a new store with the given max total size (0 = unlimited).
    pub fn new(max_total_size_mb: u64) -> Self {
        Self {
            apks: Arc::new(Mutex::new(HashMap::new())),
            max_total_size_bytes: max_total_size_mb * 1024 * 1024,
        }
    }

    /// Adds a downloaded APK to the store.
    pub fn add(&self, apk: DownloadedApk) -> Result<String, String> {
        // Check total size limit
        if self.max_total_size_bytes > 0 {
            let current_size = self.total_size_bytes();
            if current_size + apk.size_bytes > self.max_total_size_bytes {
                return Err(format!(
                    "Storage limit exceeded: {} MB used, {} MB limit",
                    current_size / (1024 * 1024),
                    self.max_total_size_bytes / (1024 * 1024)
                ));
            }
        }

        let id = apk.id.clone();
        let mut apks = self.apks.lock().map_err(|e| format!("Lock error: {e}"))?;
        apks.insert(id.clone(), apk);
        Ok(id)
    }

    /// Gets a downloaded APK by ID.
    pub fn get(&self, id: &str) -> Option<DownloadedApk> {
        self.apks.lock().ok()?.get(id).cloned()
    }

    /// Gets a downloaded APK by package name.
    pub fn get_by_package(&self, package_name: &str) -> Option<DownloadedApk> {
        self.apks
            .lock()
            .ok()?
            .values()
            .find(|a| a.package_name == package_name)
            .cloned()
    }

    /// Lists all downloaded APKs, sorted by download time (newest first).
    pub fn list(&self) -> Vec<DownloadedApk> {
        match self.apks.lock() {
            Ok(apks) => {
                let mut result: Vec<DownloadedApk> = apks.values().cloned().collect();
                result.sort_by_key(|a| std::cmp::Reverse(a.downloaded_at));
                result
            }
            Err(_) => Vec::new(),
        }
    }

    /// Removes a downloaded APK from the store.
    pub fn remove(&self, id: &str) -> Result<DownloadedApk, String> {
        let mut apks = self.apks.lock().map_err(|e| format!("Lock error: {e}"))?;
        apks.remove(id)
            .ok_or(format!("Downloaded APK {id} not found"))
    }

    /// Removes a downloaded APK by package name.
    pub fn remove_by_package(&self, package_name: &str) -> Result<DownloadedApk, String> {
        let id = self
            .get_by_package(package_name)
            .map(|a| a.id)
            .ok_or(format!("No downloaded APK for {package_name}"))?;
        self.remove(&id)
    }

    /// Returns the total size of all downloaded APKs.
    pub fn total_size_bytes(&self) -> u64 {
        self.apks
            .lock()
            .map(|a| a.values().map(|apk| apk.size_bytes).sum())
            .unwrap_or(0)
    }

    /// Returns the count of downloaded APKs.
    pub fn count(&self) -> usize {
        self.apks.lock().map(|a| a.len()).unwrap_or(0)
    }

    /// Returns a storage summary.
    pub fn summary(&self) -> DownloadedApkStorageSummary {
        let apks = match self.apks.lock() {
            Ok(a) => a,
            Err(_) => {
                return DownloadedApkStorageSummary {
                    total_count: 0,
                    total_size_bytes: 0,
                    oldest_downloaded_at: None,
                    newest_downloaded_at: None,
                };
            }
        };

        let timestamps: Vec<i64> = apks.values().map(|a| a.downloaded_at).collect();

        DownloadedApkStorageSummary {
            total_count: apks.len(),
            total_size_bytes: apks.values().map(|a| a.size_bytes).sum(),
            oldest_downloaded_at: timestamps.iter().min().copied(),
            newest_downloaded_at: timestamps.iter().max().copied(),
        }
    }

    /// Clears all downloaded APKs.
    pub fn clear_all(&self) -> usize {
        let mut apks = match self.apks.lock() {
            Ok(a) => a,
            Err(_) => return 0,
        };
        let count = apks.len();
        apks.clear();
        count
    }

    /// Removes APKs older than the given number of days.
    pub fn cleanup_old(&self, older_than_days: u32) -> usize {
        let cutoff = current_timestamp() - (older_than_days as i64 * 24 * 60 * 60 * 1000);

        let mut apks = match self.apks.lock() {
            Ok(a) => a,
            Err(_) => return 0,
        };

        let before = apks.len();
        apks.retain(|_, apk| apk.downloaded_at > cutoff);
        before - apks.len()
    }

    /// Sets the checksum for a downloaded APK.
    pub fn set_checksum(&self, id: &str, checksum: &str) -> Result<(), String> {
        let mut apks = self.apks.lock().map_err(|e| format!("Lock error: {e}"))?;
        let apk = apks
            .get_mut(id)
            .ok_or(format!("Downloaded APK {id} not found"))?;
        apk.checksum = Some(checksum.to_string());
        Ok(())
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

    fn make_apk(package_name: &str, size_bytes: u64) -> DownloadedApk {
        DownloadedApk::new(
            "game-1",
            package_name,
            "Test App",
            1,
            "1.0.0",
            "/downloads/app.apk",
            size_bytes,
            ApkFileType::Apk,
        )
    }

    #[test]
    fn test_apk_file_type_is_split() {
        assert!(!ApkFileType::Apk.is_split());
        assert!(ApkFileType::Xapk.is_split());
        assert!(ApkFileType::Apkm.is_split());
        assert!(ApkFileType::Apks.is_split());
        assert!(!ApkFileType::Aab.is_split());
    }

    #[test]
    fn test_apk_file_type_extension() {
        assert_eq!(ApkFileType::Apk.extension(), "apk");
        assert_eq!(ApkFileType::Xapk.extension(), "xapk");
        assert_eq!(ApkFileType::Aab.extension(), "aab");
    }

    #[test]
    fn test_apk_file_type_from_extension() {
        assert_eq!(ApkFileType::from_extension("apk"), Some(ApkFileType::Apk));
        assert_eq!(ApkFileType::from_extension("APK"), Some(ApkFileType::Apk));
        assert_eq!(ApkFileType::from_extension("xapk"), Some(ApkFileType::Xapk));
        assert_eq!(ApkFileType::from_extension("zip"), None);
    }

    #[test]
    fn test_downloaded_apk_new() {
        let apk = make_apk("com.example.app", 1000);
        assert!(!apk.id.is_empty());
        assert_eq!(apk.package_name, "com.example.app");
        assert_eq!(apk.size_bytes, 1000);
        assert!(apk.downloaded_at > 0);
        assert!(!apk.needs_split_install());
    }

    #[test]
    fn test_downloaded_apk_needs_split_install() {
        let mut apk = make_apk("com.example.app", 1000);
        assert!(!apk.needs_split_install());
        apk.file_type = ApkFileType::Xapk;
        assert!(apk.needs_split_install());
    }

    #[test]
    fn test_store_add_and_get() {
        let store = DownloadedApkStore::new(0); // unlimited
        let apk = make_apk("com.example.app", 1000);
        let id = store.add(apk).expect("Failed to add");

        let retrieved = store.get(&id).expect("APK not found");
        assert_eq!(retrieved.package_name, "com.example.app");
    }

    #[test]
    fn test_store_get_by_package() {
        let store = DownloadedApkStore::new(0);
        store.add(make_apk("com.example.app", 1000)).unwrap();

        let apk = store
            .get_by_package("com.example.app")
            .expect("APK not found");
        assert_eq!(apk.package_name, "com.example.app");
        assert!(store.get_by_package("com.example.other").is_none());
    }

    #[test]
    fn test_store_list_sorted() {
        let store = DownloadedApkStore::new(0);

        let mut apk1 = make_apk("com.example.a", 1000);
        apk1.downloaded_at = 1000;
        let mut apk2 = make_apk("com.example.b", 1000);
        apk2.downloaded_at = 3000;
        let mut apk3 = make_apk("com.example.c", 1000);
        apk3.downloaded_at = 2000;

        store.add(apk1).unwrap();
        store.add(apk2).unwrap();
        store.add(apk3).unwrap();

        let list = store.list();
        assert_eq!(list.len(), 3);
        // Newest first
        assert_eq!(list[0].package_name, "com.example.b");
        assert_eq!(list[1].package_name, "com.example.c");
        assert_eq!(list[2].package_name, "com.example.a");
    }

    #[test]
    fn test_store_remove() {
        let store = DownloadedApkStore::new(0);
        let id = store.add(make_apk("com.example.app", 1000)).unwrap();

        let removed = store.remove(&id).expect("Failed to remove");
        assert_eq!(removed.package_name, "com.example.app");
        assert_eq!(store.count(), 0);
    }

    #[test]
    fn test_store_remove_by_package() {
        let store = DownloadedApkStore::new(0);
        store.add(make_apk("com.example.app", 1000)).unwrap();

        let removed = store
            .remove_by_package("com.example.app")
            .expect("Failed to remove");
        assert_eq!(removed.package_name, "com.example.app");
        assert_eq!(store.count(), 0);
    }

    #[test]
    fn test_store_remove_not_found() {
        let store = DownloadedApkStore::new(0);
        assert!(store.remove("nonexistent").is_err());
        assert!(store.remove_by_package("com.example.nonexistent").is_err());
    }

    #[test]
    fn test_store_total_size() {
        let store = DownloadedApkStore::new(0);
        store.add(make_apk("com.example.a", 1000)).unwrap();
        store.add(make_apk("com.example.b", 2000)).unwrap();

        assert_eq!(store.total_size_bytes(), 3000);
    }

    #[test]
    fn test_store_size_limit() {
        let store = DownloadedApkStore::new(1); // 1 MB limit

        // Add 500 KB - should succeed
        store.add(make_apk("com.example.a", 500 * 1024)).unwrap();

        // Add another 600 KB - should fail (total would be 1.1 MB)
        let result = store.add(make_apk("com.example.b", 600 * 1024));
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("Storage limit exceeded"));
    }

    #[test]
    fn test_store_summary() {
        let store = DownloadedApkStore::new(0);

        let mut apk1 = make_apk("com.example.a", 1000);
        apk1.downloaded_at = 1000;
        let mut apk2 = make_apk("com.example.b", 2000);
        apk2.downloaded_at = 3000;

        store.add(apk1).unwrap();
        store.add(apk2).unwrap();

        let summary = store.summary();
        assert_eq!(summary.total_count, 2);
        assert_eq!(summary.total_size_bytes, 3000);
        assert_eq!(summary.oldest_downloaded_at, Some(1000));
        assert_eq!(summary.newest_downloaded_at, Some(3000));
    }

    #[test]
    fn test_store_clear_all() {
        let store = DownloadedApkStore::new(0);
        store.add(make_apk("com.example.a", 1000)).unwrap();
        store.add(make_apk("com.example.b", 1000)).unwrap();

        let cleared = store.clear_all();
        assert_eq!(cleared, 2);
        assert_eq!(store.count(), 0);
    }

    #[test]
    fn test_store_cleanup_old() {
        let store = DownloadedApkStore::new(0);

        let mut old_apk = make_apk("com.example.old", 1000);
        old_apk.downloaded_at = 1000; // Very old
        let mut new_apk = make_apk("com.example.new", 1000);
        new_apk.downloaded_at = current_timestamp();

        store.add(old_apk).unwrap();
        store.add(new_apk).unwrap();

        // Cleanup APKs older than 1 day
        let removed = store.cleanup_old(1);
        assert_eq!(removed, 1);
        assert_eq!(store.count(), 1);
        assert!(store.get_by_package("com.example.new").is_some());
    }

    #[test]
    fn test_store_set_checksum() {
        let store = DownloadedApkStore::new(0);
        let id = store.add(make_apk("com.example.app", 1000)).unwrap();

        store
            .set_checksum(&id, "abc123")
            .expect("Failed to set checksum");
        let apk = store.get(&id).unwrap();
        assert_eq!(apk.checksum, Some("abc123".into()));
    }

    #[test]
    fn test_apk_file_type_serialization() {
        assert_eq!(serde_json::to_string(&ApkFileType::Apk).unwrap(), "\"apk\"");
        assert_eq!(
            serde_json::to_string(&ApkFileType::Xapk).unwrap(),
            "\"xapk\""
        );
    }

    #[test]
    fn test_downloaded_apk_serialization() {
        let apk = make_apk("com.example.app", 1000);
        let json = serde_json::to_string(&apk).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("versionCode"));
        assert!(json.contains("filePath"));
        assert!(json.contains("sizeBytes"));
        assert!(json.contains("fileType"));

        let deserialized: DownloadedApk =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.app");
    }

    #[test]
    fn test_storage_summary_serialization() {
        let summary = DownloadedApkStorageSummary {
            total_count: 5,
            total_size_bytes: 50_000_000,
            oldest_downloaded_at: Some(1000),
            newest_downloaded_at: Some(5000),
        };

        let json = serde_json::to_string(&summary).expect("Failed to serialize");
        assert!(json.contains("totalCount"));
        assert!(json.contains("totalSizeBytes"));
    }
}
