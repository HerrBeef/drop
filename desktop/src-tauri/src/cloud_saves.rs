use std::path::{Path, PathBuf};

use log::{debug, warn};
use serde::{Deserialize, Serialize};

use remote::{
    auth::generate_authorization_header,
    error::{DropServerError, RemoteAccessError},
    requests::generate_url,
    utils::DROP_CLIENT_ASYNC,
};

use crate::cloud_saves_ludusavi::detect_from_manifest;
use crate::cloud_saves_script::{ScriptContext, ScriptResult, execute_save_script};

/// Save slot information as returned by the server API.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSlotInfo {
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

/// Metadata stored inside each save archive.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveArchiveMetadata {
    pub game_id: String,
    pub slot_index: u32,
    pub files: Vec<SaveArchiveEntry>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveArchiveEntry {
    /// Path inside the archive
    pub archive_path: String,
    /// Original absolute path on the system
    pub original_path: String,
    /// Whether this entry is a directory
    pub is_dir: bool,
}

/// List all save slots for a game.
#[tauri::command]
pub async fn cloud_saves_list(game_id: String) -> Result<Vec<SaveSlotInfo>, RemoteAccessError> {
    let url = generate_url(&["/api/v1/client/saves", &game_id], &[])?;
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!("cloud_saves_list failed with status {}", response.status());
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to list save slots".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(response.json().await?)
}

/// Create a new save slot for a game.
#[tauri::command]
pub async fn cloud_saves_create(game_id: String) -> Result<SaveSlotInfo, RemoteAccessError> {
    let url = generate_url(&["/api/v1/client/saves", &game_id], &[])?;
    let response = DROP_CLIENT_ASYNC
        .post(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_create failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to create save slot".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(response.json().await?)
}

/// Delete a save slot.
#[tauri::command]
pub async fn cloud_saves_delete(game_id: String, slot_index: u32) -> Result<(), RemoteAccessError> {
    let url = generate_url(
        &["/api/v1/client/saves", &game_id, &slot_index.to_string()],
        &[],
    )?;
    let response = DROP_CLIENT_ASYNC
        .delete(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_delete failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to delete save slot".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(())
}

/// Back up save files to a cloud save slot.
///
/// Creates a tar.zst archive from the provided absolute paths and uploads
/// it to the server.
#[tauri::command]
pub async fn cloud_saves_backup(
    game_id: String,
    slot_index: u32,
    paths: Vec<String>,
) -> Result<(), String> {
    if paths.is_empty() {
        return Err("No paths provided for backup".to_owned());
    }

    // Build the archive in a temp file
    let temp_dir = tempfile::tempdir().map_err(|e| format!("Temp dir error: {e}"))?;
    let archive_path = temp_dir.path().join("save.tar.zst");

    let entries = create_save_archive(&archive_path, &game_id, slot_index, &paths)?;
    debug!("Created save archive with {} entries", entries.len());

    // Read the archive for upload
    let archive_data =
        std::fs::read(&archive_path).map_err(|e| format!("Failed to read archive: {e}"))?;

    // Upload to server
    let url = generate_url(
        &[
            "/api/v1/client/saves",
            &game_id,
            &slot_index.to_string(),
            "push",
        ],
        &[],
    )
    .map_err(|e| format!("URL error: {e}"))?;

    let response = DROP_CLIENT_ASYNC
        .post(url)
        .header("Authorization", generate_authorization_header())
        .header("Content-Type", "application/octet-stream")
        .body(archive_data)
        .send()
        .await
        .map_err(|e| format!("Upload failed: {e}"))?;

    if response.status() != 200 {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("Upload failed with status: {body}"));
    }

    Ok(())
}

/// Restore save files from a cloud save slot.
///
/// Downloads the latest archive and extracts it. Files are restored to their
/// original absolute paths (stored in the archive metadata).
#[tauri::command]
pub async fn cloud_saves_restore(game_id: String, slot_index: u32) -> Result<Vec<String>, String> {
    // Get slot info to find the latest archive object ID
    let url = generate_url(
        &["/api/v1/client/saves", &game_id, &slot_index.to_string()],
        &[],
    )
    .map_err(|e| format!("URL error: {e}"))?;

    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await
        .map_err(|e| format!("Failed to fetch slot: {e}"))?;

    if response.status() != 200 {
        return Err(format!("Slot not found: status {}", response.status()));
    }

    let slot: SaveSlotInfo = response
        .json()
        .await
        .map_err(|e| format!("Failed to parse slot: {e}"))?;

    let object_id = slot
        .history_object_ids
        .last()
        .ok_or_else(|| "No save data in this slot".to_owned())?;

    // Download the archive object
    let download_url = generate_url(&["/api/v1/client/objects", object_id], &[])
        .map_err(|e| format!("URL error: {e}"))?;

    let response = DROP_CLIENT_ASYNC
        .get(download_url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await
        .map_err(|e| format!("Download failed: {e}"))?;

    if response.status() != 200 {
        return Err(format!("Download failed: status {}", response.status()));
    }

    let archive_data = response
        .bytes()
        .await
        .map_err(|e| format!("Failed to read archive: {e}"))?;

    // Extract to temp dir, then restore files
    let temp_dir = tempfile::tempdir().map_err(|e| format!("Temp dir error: {e}"))?;
    let archive_path = temp_dir.path().join("save.tar.zst");
    std::fs::write(&archive_path, &archive_data)
        .map_err(|e| format!("Failed to write archive: {e}"))?;

    extract_save_archive(&archive_path)
}

/// Create a tar.zst archive from the given absolute paths.
/// Returns the list of entries added to the archive.
fn create_save_archive(
    archive_path: &Path,
    game_id: &str,
    slot_index: u32,
    paths: &[String],
) -> Result<Vec<SaveArchiveEntry>, String> {
    let file = std::fs::File::create(archive_path)
        .map_err(|e| format!("Failed to create archive: {e}"))?;
    let compressor =
        zstd::Encoder::new(file, 22).map_err(|e| format!("Failed to create compressor: {e}"))?;
    let mut tarball = tar::Builder::new(compressor);

    let mut entries = Vec::new();

    for (idx, path_str) in paths.iter().enumerate() {
        let path = PathBuf::from(path_str);
        if !path.exists() {
            warn!("Save path does not exist, skipping: {path_str}");
            continue;
        }

        let archive_path_str = format!("files/{idx}");
        let meta = std::fs::metadata(&path)
            .map_err(|e| format!("Failed to read metadata for {path_str}: {e}"))?;
        let is_dir = meta.is_dir();

        if is_dir {
            tarball
                .append_dir_all(&archive_path_str, &path)
                .map_err(|e| format!("Failed to add directory {path_str}: {e}"))?;
        } else {
            let mut file_handle = std::fs::File::open(&path)
                .map_err(|e| format!("Failed to open {path_str}: {e}"))?;
            tarball
                .append_file(&archive_path_str, &mut file_handle)
                .map_err(|e| format!("Failed to add file {path_str}: {e}"))?;
        }

        entries.push(SaveArchiveEntry {
            archive_path: archive_path_str,
            original_path: path_str.clone(),
            is_dir,
        });
    }

    // Write metadata
    let metadata = SaveArchiveMetadata {
        game_id: game_id.to_owned(),
        slot_index,
        files: entries.clone(),
        created_at: time::OffsetDateTime::now_utc()
            .format(&time::format_description::well_known::Rfc3339)
            .unwrap_or_default(),
    };
    let metadata_json =
        serde_json::to_vec(&metadata).map_err(|e| format!("Failed to serialize metadata: {e}"))?;
    let mut header = tar::Header::new_gnu();
    header.set_size(metadata_json.len() as u64);
    header.set_cksum();
    tarball
        .append_data(&mut header, "metadata.json", metadata_json.as_slice())
        .map_err(|e| format!("Failed to add metadata: {e}"))?;

    tarball
        .into_inner()
        .map_err(|e| format!("Failed to finish archive: {e}"))?
        .finish()
        .map_err(|e| format!("Failed to finish compression: {e}"))?;

    Ok(entries)
}

/// Extract a save archive and restore files to their original paths.
/// Returns the list of restored file paths.
fn extract_save_archive(archive_path: &Path) -> Result<Vec<String>, String> {
    let file =
        std::fs::File::open(archive_path).map_err(|e| format!("Failed to open archive: {e}"))?;
    let decompressor =
        zstd::Decoder::new(file).map_err(|e| format!("Failed to create decompressor: {e}"))?;
    let mut tarball = tar::Archive::new(decompressor);

    let temp_dir = tempfile::tempdir().map_err(|e| format!("Temp dir error: {e}"))?;
    tarball
        .unpack(temp_dir.path())
        .map_err(|e| format!("Failed to unpack archive: {e}"))?;

    // Read metadata
    let metadata_path = temp_dir.path().join("metadata.json");
    let metadata_json =
        std::fs::read(&metadata_path).map_err(|e| format!("Failed to read metadata: {e}"))?;
    let metadata: SaveArchiveMetadata = serde_json::from_slice(&metadata_json)
        .map_err(|e| format!("Failed to parse metadata: {e}"))?;

    let mut restored = Vec::new();

    for entry in &metadata.files {
        let source = temp_dir.path().join(&entry.archive_path);
        let target = PathBuf::from(&entry.original_path);

        if entry.is_dir {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create parent dir: {e}"))?;
            }
            copy_dir_all(&source, &target)?;
        } else {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("Failed to create parent dir: {e}"))?;
            }
            std::fs::copy(&source, &target)
                .map_err(|e| format!("Failed to restore {}: {e}", entry.original_path))?;
        }

        restored.push(entry.original_path.clone());
        debug!("Restored: {}", entry.original_path);
    }

    Ok(restored)
}

/// Recursively copy a directory.
fn copy_dir_all(source: &Path, target: &Path) -> Result<(), String> {
    std::fs::create_dir_all(target)
        .map_err(|e| format!("Failed to create dir {}: {e}", target.display()))?;

    for entry in std::fs::read_dir(source)
        .map_err(|e| format!("Failed to read dir {}: {e}", source.display()))?
    {
        let entry = entry.map_err(|e| format!("Dir entry error: {e}"))?;
        let entry_path = entry.path();
        let target_path = target.join(entry.file_name());

        if entry_path.is_dir() {
            copy_dir_all(&entry_path, &target_path)?;
        } else {
            std::fs::copy(&entry_path, &target_path)
                .map_err(|e| format!("Failed to copy {}: {e}", entry_path.display()))?;
        }
    }

    Ok(())
}

/// Execute a Rhai save detection script and return discovered paths.
/// This is a dry run — no backup is performed.
#[tauri::command]
pub fn cloud_saves_detect(
    game_id: String,
    game_name: String,
    script: String,
) -> Result<ScriptResult, String> {
    let context = ScriptContext {
        game_id,
        game_name,
        game_dir: None,
    };
    execute_save_script(&script, &context)
}

/// Execute a Rhai save detection script and back up the discovered paths.
#[tauri::command]
pub async fn cloud_saves_backup_script(
    game_id: String,
    game_name: String,
    slot_index: u32,
    script: String,
) -> Result<ScriptResult, String> {
    let context = ScriptContext {
        game_id: game_id.clone(),
        game_name,
        game_dir: None,
    };

    let result = execute_save_script(&script, &context)?;

    if result.paths.is_empty() {
        return Err("Script found no save files".to_owned());
    }

    // Reuse the existing backup flow
    cloud_saves_backup(game_id, slot_index, result.paths.clone()).await?;

    Ok(result)
}

/// Detect save files from a Ludusavi manifest (dry run).
#[tauri::command]
pub fn cloud_saves_detect_ludusavi(
    game_id: String,
    game_name: String,
    manifest_yaml: String,
) -> Result<ScriptResult, String> {
    let context = ScriptContext {
        game_id,
        game_name,
        game_dir: None,
    };
    detect_from_manifest(&manifest_yaml, &context)
}

/// Detect save files from a Ludusavi manifest and back them up.
#[tauri::command]
pub async fn cloud_saves_backup_ludusavi(
    game_id: String,
    game_name: String,
    slot_index: u32,
    manifest_yaml: String,
) -> Result<ScriptResult, String> {
    let context = ScriptContext {
        game_id: game_id.clone(),
        game_name,
        game_dir: None,
    };

    let result = detect_from_manifest(&manifest_yaml, &context)?;

    if result.paths.is_empty() {
        return Err("Manifest found no save files".to_owned());
    }

    cloud_saves_backup(game_id, slot_index, result.paths.clone()).await?;

    Ok(result)
}

/// A save script entry as returned by the server API.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveScriptEntry {
    pub name: String,
    pub slug: String,
    #[serde(rename = "type")]
    pub script_type: String,
    pub download_url: String,
    pub html_url: String,
}

/// Full content of a save script as returned by the server API.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveScriptContent {
    pub name: String,
    pub slug: String,
    #[serde(rename = "type")]
    pub script_type: String,
    pub content: String,
}

/// List available save scripts from the server.
#[tauri::command]
pub async fn cloud_saves_list_scripts() -> Result<Vec<SaveScriptEntry>, RemoteAccessError> {
    let url = generate_url(&["/api/v1/client/saves/scripts"], &[])?;
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_list_scripts failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to list save scripts".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(response.json().await?)
}

/// Get a specific save script from the server by slug.
#[tauri::command]
pub async fn cloud_saves_get_script(slug: String) -> Result<SaveScriptContent, RemoteAccessError> {
    let url = generate_url(&["/api/v1/client/saves/scripts", &slug], &[])?;
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_get_script failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to get save script".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(response.json().await?)
}

/// Conflict information for a save slot.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveConflictInfo {
    pub slot_index: u32,
    pub local_checksum: String,
    pub remote_checksum: String,
    pub has_local: bool,
    pub has_remote: bool,
}

/// Detect conflicts between local files and remote save slots.
///
/// Computes a checksum of the provided local paths and compares it with
/// the remote slot's latest checksum. Returns conflict info for each slot.
#[tauri::command]
pub async fn cloud_saves_detect_conflicts(
    game_id: String,
    paths: Vec<String>,
) -> Result<Vec<SaveConflictInfo>, RemoteAccessError> {
    // Compute local checksum from all provided paths
    let local_checksum = compute_paths_checksum(&paths);
    let has_local = !paths.is_empty() && paths.iter().any(|p| Path::new(p).exists());

    // Fetch remote slots
    let url = generate_url(&["/api/v1/client/saves", &game_id], &[])?;
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to list save slots".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    let slots: Vec<SaveSlotInfo> = response.json().await?;
    let mut conflicts = Vec::new();

    for slot in &slots {
        let remote_checksum = slot.history_checksums.last().cloned().unwrap_or_default();
        let has_remote = !slot.history_object_ids.is_empty();

        // Only report as conflict if both sides have data and checksums differ
        if has_local
            && has_remote
            && !remote_checksum.is_empty()
            && local_checksum != remote_checksum
        {
            conflicts.push(SaveConflictInfo {
                slot_index: slot.index as u32,
                local_checksum: local_checksum.clone(),
                remote_checksum,
                has_local,
                has_remote,
            });
        }
    }

    Ok(conflicts)
}

/// Resolve a save conflict by keeping either the local or remote version.
///
/// - `keep_local = true`: Re-upload local files (overwrites remote)
/// - `keep_local = false`: Download remote save (overwrites local)
#[tauri::command]
pub async fn cloud_saves_resolve_conflict(
    game_id: String,
    slot_index: u32,
    keep_local: bool,
    paths: Vec<String>,
) -> Result<String, String> {
    if keep_local {
        // Keep local: re-upload local files
        cloud_saves_backup(game_id, slot_index, paths).await?;
        Ok("Kept local version (uploaded to server)".to_owned())
    } else {
        // Keep remote: download and restore
        let restored = cloud_saves_restore(game_id, slot_index).await?;
        Ok(format!(
            "Kept remote version (restored {} file(s))",
            restored.len()
        ))
    }
}

/// Compute a checksum for a list of file paths.
/// Uses a simple hash of file contents and paths.
fn compute_paths_checksum(paths: &[String]) -> String {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};

    let mut hasher = DefaultHasher::new();
    for path in paths {
        path.hash(&mut hasher);
        if let Ok(data) = std::fs::read(path) {
            data.hash(&mut hasher);
        }
    }
    format!("{:x}", hasher.finish())
}

/// Rating information for a community script.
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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptVerificationInfo {
    pub status: String,
    pub notes: Option<String>,
}

/// Get ratings and verification status for a community script.
#[tauri::command]
pub async fn cloud_saves_get_script_ratings(
    slug: String,
) -> Result<ScriptRatingInfo, RemoteAccessError> {
    let url = generate_url(&["/api/v1/client/saves/scripts", &slug, "ratings"], &[])?;
    let response = DROP_CLIENT_ASYNC
        .get(url)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_get_script_ratings failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to get script ratings".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(response.json().await?)
}

/// Submit a rating for a community script.
#[tauri::command]
pub async fn cloud_saves_submit_rating(
    slug: String,
    rating: i32,
    comment: Option<String>,
) -> Result<(), RemoteAccessError> {
    if !(1..=5).contains(&rating) {
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: 400,
            status_message: "Rating must be between 1 and 5".to_owned(),
            message: "Invalid rating value".to_owned(),
        }));
    }

    let url = generate_url(&["/api/v1/client/saves/scripts", &slug, "ratings"], &[])?;
    let body = serde_json::json!({
        "rating": rating,
        "comment": comment,
    });

    let response = DROP_CLIENT_ASYNC
        .post(url)
        .header("Authorization", generate_authorization_header())
        .json(&body)
        .send()
        .await?;

    if response.status() != 200 {
        warn!(
            "cloud_saves_submit_rating failed with status {}",
            response.status()
        );
        return Err(RemoteAccessError::InvalidResponse(DropServerError {
            status_code: response.status().as_u16() as usize,
            status_message: "Failed to submit rating".to_owned(),
            message: response.text().await.unwrap_or_default(),
        }));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_save_slot_info_deserialization() {
        let json = r#"{
            "gameId": "game-123",
            "userId": "user-456",
            "index": 0,
            "createdAt": "2026-01-01T00:00:00Z",
            "playtime": 1.5,
            "lastUsedClientId": "client-789",
            "historyObjectIds": ["obj-1", "obj-2"],
            "historyChecksums": ["abc", "def"]
        }"#;

        let slot: SaveSlotInfo = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(slot.game_id, "game-123");
        assert_eq!(slot.index, 0);
        assert_eq!(slot.history_object_ids.len(), 2);
    }

    #[test]
    fn test_save_script_entry_deserialization() {
        let json = r#"{
            "name": "unity-template.rhai",
            "slug": "unity-template",
            "type": "rhai",
            "downloadUrl": "https://example.com/unity-template.rhai",
            "htmlUrl": "https://github.com/example/unity-template.rhai"
        }"#;

        let entry: SaveScriptEntry = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(entry.name, "unity-template.rhai");
        assert_eq!(entry.slug, "unity-template");
        assert_eq!(entry.script_type, "rhai");
    }

    #[test]
    fn test_save_script_content_deserialization() {
        let json = r#"{
            "name": "unity-template.rhai",
            "slug": "unity-template",
            "type": "rhai",
            "content": "let paths = [];\npaths"
        }"#;

        let content: SaveScriptContent = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(content.slug, "unity-template");
        assert_eq!(content.script_type, "rhai");
        assert!(content.content.contains("paths"));
    }

    #[test]
    fn test_save_conflict_info_deserialization() {
        let json = r#"{
            "slotIndex": 0,
            "localChecksum": "abc123",
            "remoteChecksum": "def456",
            "hasLocal": true,
            "hasRemote": true
        }"#;

        let info: SaveConflictInfo = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(info.slot_index, 0);
        assert_eq!(info.local_checksum, "abc123");
        assert_eq!(info.remote_checksum, "def456");
        assert!(info.has_local);
        assert!(info.has_remote);
    }

    #[test]
    fn test_compute_paths_checksum_deterministic() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"test data").expect("Failed to write");

        let paths = vec![save_file.to_string_lossy().to_string()];
        let checksum1 = compute_paths_checksum(&paths);
        let checksum2 = compute_paths_checksum(&paths);
        assert_eq!(checksum1, checksum2);
        assert!(!checksum1.is_empty());
    }

    #[test]
    fn test_compute_paths_checksum_different_content() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let file1 = temp_dir.path().join("save1.sav");
        let file2 = temp_dir.path().join("save2.sav");
        std::fs::write(&file1, b"data A").expect("Failed to write");
        std::fs::write(&file2, b"data B").expect("Failed to write");

        let checksum1 = compute_paths_checksum(&[file1.to_string_lossy().to_string()]);
        let checksum2 = compute_paths_checksum(&[file2.to_string_lossy().to_string()]);
        assert_ne!(checksum1, checksum2);
    }

    #[test]
    fn test_compute_paths_checksum_empty() {
        let checksum = compute_paths_checksum(&[]);
        assert!(!checksum.is_empty());
    }

    #[test]
    fn test_script_rating_info_deserialization() {
        let json = r#"{
            "slug": "unity-template",
            "ratings": [
                {
                    "rating": 5,
                    "comment": "Great!",
                    "createdAt": "2026-01-01T00:00:00Z",
                    "user": { "username": "user1", "displayName": "User 1" }
                }
            ],
            "averageRating": 5.0,
            "totalRatings": 1,
            "verification": { "status": "VERIFIED", "notes": "Tested" },
            "userRating": 5
        }"#;

        let info: ScriptRatingInfo = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(info.slug, "unity-template");
        assert_eq!(info.average_rating, 5.0);
        assert_eq!(info.total_ratings, 1);
        assert_eq!(info.verification.status, "VERIFIED");
        assert_eq!(info.user_rating, Some(5));
        assert_eq!(info.ratings.len(), 1);
        assert_eq!(info.ratings[0].user.username, "user1");
    }

    #[test]
    fn test_save_slot_info_defaults() {
        let json = r#"{
            "gameId": "game-123",
            "userId": "user-456",
            "index": 1,
            "createdAt": "2026-01-01T00:00:00Z",
            "lastUsedClientId": null
        }"#;

        let slot: SaveSlotInfo = serde_json::from_str(json).expect("Failed to parse");
        assert_eq!(slot.playtime, 0.0);
        assert!(slot.history_object_ids.is_empty());
        assert!(slot.history_checksums.is_empty());
    }

    #[test]
    fn test_archive_round_trip() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");

        // Create test files
        let save_dir = temp_dir.path().join("game_saves");
        std::fs::create_dir_all(&save_dir).expect("Failed to create save dir");
        let save_file = save_dir.join("save1.sav");
        std::fs::write(&save_file, b"save data 1").expect("Failed to write save");
        let config_file = temp_dir.path().join("config.ini");
        std::fs::write(&config_file, b"config data").expect("Failed to write config");

        // Create archive
        let archive_path = temp_dir.path().join("test.tar.zst");
        let paths = vec![
            save_dir.to_string_lossy().to_string(),
            config_file.to_string_lossy().to_string(),
        ];
        let entries = create_save_archive(&archive_path, "test-game", 0, &paths)
            .expect("Failed to create archive");
        assert_eq!(entries.len(), 2);

        // Modify the original files
        std::fs::write(&save_file, b"modified").expect("Failed to modify");
        std::fs::remove_file(&config_file).expect("Failed to remove");

        // Extract (restores to original paths)
        let restored = extract_save_archive(&archive_path).expect("Failed to extract");
        assert_eq!(restored.len(), 2);

        // Verify files were restored
        let content = std::fs::read(&save_file).expect("Failed to read restored save");
        assert_eq!(content, b"save data 1");
        assert!(config_file.exists());
    }

    #[test]
    fn test_archive_empty_paths() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let archive_path = temp_dir.path().join("empty.tar.zst");
        let result = create_save_archive(&archive_path, "test-game", 0, &[]);
        assert!(result.is_ok());
        let entries = result.unwrap();
        assert!(entries.is_empty());
    }

    #[test]
    fn test_archive_nonexistent_paths_skipped() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let archive_path = temp_dir.path().join("test.tar.zst");
        let paths = vec!["/nonexistent/path/to/save".to_string()];
        let entries = create_save_archive(&archive_path, "test-game", 0, &paths)
            .expect("Failed to create archive");
        assert!(entries.is_empty());
    }

    #[test]
    fn test_copy_dir_all() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let source = temp_dir.path().join("source");
        let target = temp_dir.path().join("target");

        std::fs::create_dir_all(source.join("subdir")).expect("Failed to create dirs");
        std::fs::write(source.join("file1.txt"), b"hello").expect("Failed to write");
        std::fs::write(source.join("subdir/file2.txt"), b"world").expect("Failed to write");

        copy_dir_all(&source, &target).expect("Failed to copy");

        assert!(target.join("file1.txt").exists());
        assert!(target.join("subdir/file2.txt").exists());
        let content = std::fs::read(target.join("subdir/file2.txt")).expect("Failed to read");
        assert_eq!(content, b"world");
    }
}
