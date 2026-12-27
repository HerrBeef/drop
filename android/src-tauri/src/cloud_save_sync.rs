use std::path::{Path, PathBuf};
use std::sync::Arc;

use log::debug;
use serde::{Deserialize, Serialize};

use crate::cloud_save_manager::CloudSaveManager;
use crate::settings::SettingsStore;

/// Server save slot representation (matches server API).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerSaveSlot {
    pub game_id: String,
    pub user_id: String,
    pub index: i64,
    pub created_at: String,
    #[serde(default)]
    pub playtime: f64,
    pub last_used_client_id: Option<String>,
    #[serde(default)]
    pub history_object_ids: Vec<String>,
    #[serde(default)]
    pub history_checksums: Vec<String>,
}

/// Result of a sync operation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncResult {
    pub uploaded: usize,
    pub downloaded: usize,
    pub conflicts: usize,
    pub errors: Vec<String>,
}

/// A community script entry from the server.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptEntry {
    pub name: String,
    pub slug: String,
    #[serde(rename = "type")]
    pub script_type: String,
    pub download_url: String,
    pub html_url: String,
    #[serde(default)]
    pub average_rating: f64,
    #[serde(default)]
    pub total_ratings: i64,
    #[serde(default = "default_verification_status")]
    pub verification_status: String,
}

fn default_verification_status() -> String {
    "PENDING".to_owned()
}

/// Full content of a community script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptContent {
    pub name: String,
    pub slug: String,
    #[serde(rename = "type")]
    pub script_type: String,
    pub content: String,
}

/// A single rating entry for a script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRatingEntry {
    pub rating: i32,
    pub comment: Option<String>,
    pub created_at: String,
    pub user: ScriptRatingUser,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRatingUser {
    pub username: String,
    pub display_name: String,
}

/// Verification info for a script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptVerificationInfo {
    pub status: String,
    pub notes: Option<String>,
}

/// Ratings info for a script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptRatingInfo {
    pub slug: String,
    pub ratings: Vec<ScriptRatingEntry>,
    pub average_rating: f64,
    pub total_ratings: i64,
    pub verification: ScriptVerificationInfo,
    pub user_rating: Option<i32>,
}

impl SyncResult {
    pub fn new() -> Self {
        Self {
            uploaded: 0,
            downloaded: 0,
            conflicts: 0,
            errors: Vec::new(),
        }
    }
}

impl Default for SyncResult {
    fn default() -> Self {
        Self::new()
    }
}

/// HTTP client for cloud save sync with the Headwater server.
pub struct CloudSaveSync {
    client: reqwest::Client,
    settings: Arc<SettingsStore>,
}

impl CloudSaveSync {
    pub fn new(settings: Arc<SettingsStore>) -> Self {
        Self {
            client: reqwest::Client::new(),
            settings,
        }
    }

    /// Returns the base URL for API requests.
    fn base_url(&self) -> Result<String, String> {
        self.settings
            .server_url
            .as_ref()
            .ok_or_else(|| "Server URL not configured".to_owned())
            .map(|u| u.trim_end_matches('/').to_owned())
    }

    /// Returns the authorization header value.
    fn auth_header(&self) -> Result<String, String> {
        self.settings
            .auth_token
            .as_ref()
            .ok_or_else(|| "Auth token not configured".to_owned())
            .map(|t| format!("Bearer {t}"))
    }

    /// List save slots from the server for a game.
    pub async fn list_remote_slots(&self, game_id: &str) -> Result<Vec<ServerSaveSlot>, String> {
        let url = format!("{}/api/v1/client/saves/{}", self.base_url()?, game_id);
        debug!("Fetching remote slots: {url}");

        let response = self
            .client
            .get(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        response
            .json()
            .await
            .map_err(|e| format!("Failed to parse response: {e}"))
    }

    /// Create a new save slot on the server.
    pub async fn create_remote_slot(&self, game_id: &str) -> Result<ServerSaveSlot, String> {
        let url = format!("{}/api/v1/client/saves/{}", self.base_url()?, game_id);
        debug!("Creating remote slot: {url}");

        let response = self
            .client
            .post(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        response
            .json()
            .await
            .map_err(|e| format!("Failed to parse response: {e}"))
    }

    /// Upload a save archive to the server.
    pub async fn push_save(
        &self,
        game_id: &str,
        slot_index: u32,
        archive_data: Vec<u8>,
    ) -> Result<(), String> {
        let url = format!(
            "{}/api/v1/client/saves/{}/{}/push",
            self.base_url()?,
            game_id,
            slot_index
        );
        debug!("Pushing save to: {url} ({} bytes)", archive_data.len());

        let response = self
            .client
            .post(&url)
            .header("Authorization", self.auth_header()?)
            .header("Content-Type", "application/octet-stream")
            .body(archive_data)
            .send()
            .await
            .map_err(|e| format!("Upload failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        Ok(())
    }

    /// Download a save archive from the server.
    pub async fn pull_save(&self, game_id: &str, slot_index: u32) -> Result<Vec<u8>, String> {
        // First get slot info to find the latest object ID
        let url = format!(
            "{}/api/v1/client/saves/{}/{}",
            self.base_url()?,
            game_id,
            slot_index
        );
        debug!("Fetching slot info: {url}");

        let response = self
            .client
            .get(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        let slot: ServerSaveSlot = response
            .json()
            .await
            .map_err(|e| format!("Failed to parse slot: {e}"))?;

        let object_id = slot
            .history_object_ids
            .last()
            .ok_or_else(|| "No save data in this slot".to_owned())?;

        // Download the archive object
        let download_url = format!("{}/api/v1/client/objects/{}", self.base_url()?, object_id);
        debug!("Downloading object: {download_url}");

        let response = self
            .client
            .get(&download_url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Download failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            return Err(format!("Download returned {status}"));
        }

        response
            .bytes()
            .await
            .map(|b| b.to_vec())
            .map_err(|e| format!("Failed to read archive: {e}"))
    }

    /// Delete a save slot on the server.
    pub async fn delete_remote_slot(&self, game_id: &str, slot_index: u32) -> Result<(), String> {
        let url = format!(
            "{}/api/v1/client/saves/{}/{}",
            self.base_url()?,
            game_id,
            slot_index
        );
        debug!("Deleting remote slot: {url}");

        let response = self
            .client
            .delete(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        Ok(())
    }

    /// Sync all pending uploads for a game.
    pub async fn sync_pending_uploads(
        &self,
        manager: &CloudSaveManager,
        game_id: &str,
        package_name: &str,
    ) -> SyncResult {
        let mut result = SyncResult::new();
        let pending = manager.pending_uploads();

        for slot in pending.iter().filter(|s| s.package_name == package_name) {
            let Some(local_path) = &slot.local_path else {
                result
                    .errors
                    .push(format!("Slot {} has no local file", slot.slot_index));
                continue;
            };

            match create_archive(local_path) {
                Ok(archive_data) => {
                    match self.push_save(game_id, slot.slot_index, archive_data).await {
                        Ok(()) => {
                            let checksum = compute_checksum(local_path);
                            if let Err(e) = manager.mark_synced(
                                package_name,
                                slot.slot_index,
                                &format!("synced-{}", slot.slot_index),
                                &checksum,
                            ) {
                                result.errors.push(format!(
                                    "Failed to mark slot {} synced: {e}",
                                    slot.slot_index
                                ));
                            } else {
                                result.uploaded += 1;
                            }
                        }
                        Err(e) => {
                            result
                                .errors
                                .push(format!("Failed to upload slot {}: {e}", slot.slot_index));
                        }
                    }
                }
                Err(e) => {
                    result.errors.push(format!(
                        "Failed to create archive for slot {}: {e}",
                        slot.slot_index
                    ));
                }
            }
        }

        result
    }

    /// Download a remote save and extract it locally.
    pub async fn download_and_extract(
        &self,
        manager: &CloudSaveManager,
        game_id: &str,
        package_name: &str,
        slot_index: u32,
        target_dir: &Path,
    ) -> Result<Vec<String>, String> {
        let archive_data = self.pull_save(game_id, slot_index).await?;
        let restored = extract_archive(&archive_data, target_dir)?;

        // Update local slot state
        if let Some(slot) = manager.get_slot(package_name, slot_index) {
            let checksum = slot.checksum.clone();
            manager.mark_synced(package_name, slot_index, "downloaded", &checksum)?;
        }

        Ok(restored)
    }

    /// List available community scripts from the server.
    pub async fn list_scripts(&self) -> Result<Vec<ScriptEntry>, String> {
        let url = format!("{}/api/v1/client/saves/scripts", self.base_url()?);
        debug!("Fetching scripts: {url}");

        let response = self
            .client
            .get(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        response
            .json()
            .await
            .map_err(|e| format!("Failed to parse response: {e}"))
    }

    /// Get a specific script's content from the server.
    pub async fn get_script(&self, slug: &str) -> Result<ScriptContent, String> {
        let url = format!("{}/api/v1/client/saves/scripts/{}", self.base_url()?, slug);
        debug!("Fetching script: {url}");

        let response = self
            .client
            .get(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        response
            .json()
            .await
            .map_err(|e| format!("Failed to parse response: {e}"))
    }

    /// Get ratings for a script from the server.
    pub async fn get_script_ratings(&self, slug: &str) -> Result<ScriptRatingInfo, String> {
        let url = format!(
            "{}/api/v1/client/saves/scripts/{}/ratings",
            self.base_url()?,
            slug
        );
        debug!("Fetching ratings: {url}");

        let response = self
            .client
            .get(&url)
            .header("Authorization", self.auth_header()?)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        response
            .json()
            .await
            .map_err(|e| format!("Failed to parse response: {e}"))
    }

    /// Submit a rating for a script.
    pub async fn submit_rating(
        &self,
        slug: &str,
        rating: i32,
        comment: Option<String>,
    ) -> Result<(), String> {
        if !(1..=5).contains(&rating) {
            return Err("Rating must be between 1 and 5".to_owned());
        }

        let url = format!(
            "{}/api/v1/client/saves/scripts/{}/ratings",
            self.base_url()?,
            slug
        );
        debug!("Submitting rating: {url}");

        let body = serde_json::json!({
            "rating": rating,
            "comment": comment,
        });

        let response = self
            .client
            .post(&url)
            .header("Authorization", self.auth_header()?)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Request failed: {e}"))?;

        if response.status() != 200 {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(format!("Server returned {status}: {body}"));
        }

        Ok(())
    }
}

/// Create a tar.zst archive from a local path.
fn create_archive(path: &str) -> Result<Vec<u8>, String> {
    let path = PathBuf::from(path);
    if !path.exists() {
        return Err(format!("Path does not exist: {path:?}"));
    }

    let mut buffer = Vec::new();
    {
        let compressor = zstd::Encoder::new(&mut buffer, 22)
            .map_err(|e| format!("Failed to create compressor: {e}"))?;
        let mut tarball = tar::Builder::new(compressor);

        if path.is_dir() {
            tarball
                .append_dir_all("save", &path)
                .map_err(|e| format!("Failed to add directory: {e}"))?;
        } else {
            let mut file =
                std::fs::File::open(&path).map_err(|e| format!("Failed to open file: {e}"))?;
            tarball
                .append_file("save", &mut file)
                .map_err(|e| format!("Failed to add file: {e}"))?;
        }

        tarball
            .into_inner()
            .map_err(|e| format!("Failed to finish archive: {e}"))?
            .finish()
            .map_err(|e| format!("Failed to finish compression: {e}"))?;
    }

    Ok(buffer)
}

/// Extract a tar.zst archive to a target directory.
fn extract_archive(data: &[u8], target_dir: &Path) -> Result<Vec<String>, String> {
    let cursor = std::io::Cursor::new(data);
    let decompressor =
        zstd::Decoder::new(cursor).map_err(|e| format!("Failed to create decompressor: {e}"))?;
    let mut tarball = tar::Archive::new(decompressor);

    std::fs::create_dir_all(target_dir).map_err(|e| format!("Failed to create target dir: {e}"))?;

    tarball
        .unpack(target_dir)
        .map_err(|e| format!("Failed to unpack archive: {e}"))?;

    let mut restored = Vec::new();
    for entry in
        std::fs::read_dir(target_dir).map_err(|e| format!("Failed to read target dir: {e}"))?
    {
        let entry = entry.map_err(|e| format!("Dir entry error: {e}"))?;
        restored.push(entry.path().to_string_lossy().to_string());
    }

    Ok(restored)
}

/// Compute a simple checksum for a file.
fn compute_checksum(path: &str) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut hasher = DefaultHasher::new();
    if let Ok(data) = std::fs::read(path) {
        data.hash(&mut hasher);
    }
    format!("{:x}", hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_settings() -> Arc<SettingsStore> {
        Arc::new(SettingsStore {
            server_url: Some("https://example.com".into()),
            auth_token: Some("test-token".into()),
            client_id: Some("test-client".into()),
            client_name: "Test Device".into(),
            wifi_only_downloads: true,
            auto_update_check: true,
        })
    }

    #[test]
    fn test_sync_result_new() {
        let result = SyncResult::new();
        assert_eq!(result.uploaded, 0);
        assert_eq!(result.downloaded, 0);
        assert_eq!(result.conflicts, 0);
        assert!(result.errors.is_empty());
    }

    #[test]
    fn test_server_save_slot_deserialization() {
        let json = r#"{
            "gameId": "game-123",
            "userId": "user-456",
            "index": 0,
            "createdAt": "2026-01-01T00:00:00Z",
            "playtime": 1.5,
            "lastUsedClientId": "client-789",
            "historyObjectIds": ["obj-1"],
            "historyChecksums": ["abc"]
        }"#;

        let slot: ServerSaveSlot = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(slot.game_id, "game-123");
        assert_eq!(slot.index, 0);
        assert_eq!(slot.history_object_ids.len(), 1);
    }

    #[test]
    fn test_server_save_slot_defaults() {
        let json = r#"{
            "gameId": "game-123",
            "userId": "user-456",
            "index": 1,
            "createdAt": "2026-01-01T00:00:00Z",
            "lastUsedClientId": null
        }"#;

        let slot: ServerSaveSlot = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(slot.playtime, 0.0);
        assert!(slot.history_object_ids.is_empty());
    }

    #[test]
    fn test_create_archive_file() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"save data").expect("Failed to write");

        let archive = create_archive(save_file.to_str().unwrap()).expect("Failed to create");
        assert!(!archive.is_empty());
    }

    #[test]
    fn test_create_archive_dir() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_dir = temp_dir.path().join("saves");
        std::fs::create_dir_all(&save_dir).expect("Failed to create dir");
        std::fs::write(save_dir.join("slot1.sav"), b"data1").expect("Failed to write");
        std::fs::write(save_dir.join("slot2.sav"), b"data2").expect("Failed to write");

        let archive = create_archive(save_dir.to_str().unwrap()).expect("Failed to create");
        assert!(!archive.is_empty());
    }

    #[test]
    fn test_create_archive_nonexistent() {
        let result = create_archive("/nonexistent/path");
        assert!(result.is_err());
    }

    #[test]
    fn test_archive_round_trip() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"original data").expect("Failed to write");

        // Create archive
        let archive = create_archive(save_file.to_str().unwrap()).expect("Failed to create");

        // Extract to new location
        let extract_dir = temp_dir.path().join("extracted");
        let restored = extract_archive(&archive, &extract_dir).expect("Failed to extract");
        assert!(!restored.is_empty());

        // Verify content
        let extracted_file = extract_dir.join("save");
        let content = std::fs::read(&extracted_file).expect("Failed to read extracted");
        assert_eq!(content, b"original data");
    }

    #[test]
    fn test_compute_checksum() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"test data").expect("Failed to write");

        let checksum1 = compute_checksum(save_file.to_str().unwrap());
        let checksum2 = compute_checksum(save_file.to_str().unwrap());
        assert_eq!(checksum1, checksum2);
        assert!(!checksum1.is_empty());
    }

    #[test]
    fn test_cloud_save_sync_base_url() {
        let sync = CloudSaveSync::new(make_settings());
        assert_eq!(sync.base_url().unwrap(), "https://example.com");
    }

    #[test]
    fn test_cloud_save_sync_base_url_trailing_slash() {
        let mut settings = SettingsStore {
            server_url: Some("https://example.com/".into()),
            auth_token: Some("test-token".into()),
            client_id: Some("test-client".into()),
            client_name: "Test Device".into(),
            wifi_only_downloads: true,
            auto_update_check: true,
        };
        settings.server_url = Some("https://example.com/".into());
        let sync = CloudSaveSync::new(Arc::new(settings));
        assert_eq!(sync.base_url().unwrap(), "https://example.com");
    }

    #[test]
    fn test_cloud_save_sync_no_server_url() {
        let settings = Arc::new(SettingsStore::default());
        let sync = CloudSaveSync::new(settings);
        assert!(sync.base_url().is_err());
    }

    #[test]
    fn test_cloud_save_sync_auth_header() {
        let sync = CloudSaveSync::new(make_settings());
        assert_eq!(sync.auth_header().unwrap(), "Bearer test-token");
    }
}
