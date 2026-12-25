use tauri::State;

use crate::downloaded_apk_store::{
    ApkFileType, DownloadedApk, DownloadedApkStorageSummary, DownloadedApkStore,
};

/// Managed downloaded APK store state.
pub struct ManagedDownloadedApkStore(pub DownloadedApkStore);

#[tauri::command]
pub fn downloaded_apks_add(
    store: State<ManagedDownloadedApkStore>,
    apk: DownloadedApk,
) -> Result<String, String> {
    store.0.add(apk)
}

#[tauri::command]
pub fn downloaded_apks_list(store: State<ManagedDownloadedApkStore>) -> Vec<DownloadedApk> {
    store.0.list()
}

#[tauri::command]
pub fn downloaded_apks_get(
    store: State<ManagedDownloadedApkStore>,
    id: String,
) -> Option<DownloadedApk> {
    store.0.get(&id)
}

#[tauri::command]
pub fn downloaded_apks_get_by_package(
    store: State<ManagedDownloadedApkStore>,
    package_name: String,
) -> Option<DownloadedApk> {
    store.0.get_by_package(&package_name)
}

#[tauri::command]
pub fn downloaded_apks_remove(
    store: State<ManagedDownloadedApkStore>,
    id: String,
) -> Result<DownloadedApk, String> {
    store.0.remove(&id)
}

#[tauri::command]
pub fn downloaded_apks_remove_by_package(
    store: State<ManagedDownloadedApkStore>,
    package_name: String,
) -> Result<DownloadedApk, String> {
    store.0.remove_by_package(&package_name)
}

#[tauri::command]
pub fn downloaded_apks_count(store: State<ManagedDownloadedApkStore>) -> usize {
    store.0.count()
}

#[tauri::command]
pub fn downloaded_apks_total_size(store: State<ManagedDownloadedApkStore>) -> u64 {
    store.0.total_size_bytes()
}

#[tauri::command]
pub fn downloaded_apks_summary(
    store: State<ManagedDownloadedApkStore>,
) -> DownloadedApkStorageSummary {
    store.0.summary()
}

#[tauri::command]
pub fn downloaded_apks_clear_all(store: State<ManagedDownloadedApkStore>) -> usize {
    store.0.clear_all()
}

#[tauri::command]
pub fn downloaded_apks_cleanup_old(
    store: State<ManagedDownloadedApkStore>,
    older_than_days: u32,
) -> usize {
    store.0.cleanup_old(older_than_days)
}

#[tauri::command]
pub fn downloaded_apks_set_checksum(
    store: State<ManagedDownloadedApkStore>,
    id: String,
    checksum: String,
) -> Result<(), String> {
    store.0.set_checksum(&id, &checksum)
}

#[tauri::command]
pub fn downloaded_apks_parse_file_type(extension: String) -> Option<ApkFileType> {
    ApkFileType::from_extension(&extension)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_managed_store() {
        let store = ManagedDownloadedApkStore(DownloadedApkStore::new(0));
        let apk = DownloadedApk::new(
            "game-1",
            "com.example.app",
            "Test",
            1,
            "1.0.0",
            "/tmp/app.apk",
            1000,
            ApkFileType::Apk,
        );
        store.0.add(apk).expect("Failed to add");
        assert_eq!(store.0.count(), 1);
    }

    #[test]
    fn test_parse_file_type() {
        assert_eq!(
            downloaded_apks_parse_file_type("apk".into()),
            Some(ApkFileType::Apk)
        );
        assert_eq!(
            downloaded_apks_parse_file_type("xapk".into()),
            Some(ApkFileType::Xapk)
        );
        assert_eq!(downloaded_apks_parse_file_type("zip".into()), None);
    }
}
