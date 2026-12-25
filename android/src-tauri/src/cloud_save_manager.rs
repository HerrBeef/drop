use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

/// A single save slot for a game.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSlot {
    pub game_id: String,
    pub package_name: String,
    pub slot_index: u32,
    pub name: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub size_bytes: u64,
    pub checksum: String,
    pub local_path: Option<String>,
    pub remote_object_id: Option<String>,
    pub sync_status: SaveSyncStatus,
}

/// Sync status of a save slot.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SaveSyncStatus {
    LocalOnly,
    Synced,
    PendingUpload,
    PendingDownload,
    Conflict,
    Error,
}

impl SaveSlot {
    pub fn new(game_id: &str, package_name: &str, slot_index: u32, name: &str) -> Self {
        let now = current_timestamp();
        Self {
            game_id: game_id.to_string(),
            package_name: package_name.to_string(),
            slot_index,
            name: name.to_string(),
            created_at: now,
            updated_at: now,
            size_bytes: 0,
            checksum: String::new(),
            local_path: None,
            remote_object_id: None,
            sync_status: SaveSyncStatus::LocalOnly,
        }
    }

    /// Returns a unique key for this save slot.
    #[allow(dead_code)]
    pub fn key(&self) -> String {
        format!("{}:{}", self.package_name, self.slot_index)
    }

    /// Marks the slot as modified (needs sync).
    pub fn mark_modified(&mut self) {
        self.updated_at = current_timestamp();
        self.sync_status = SaveSyncStatus::PendingUpload;
    }

    /// Marks the slot as synced with the server.
    pub fn mark_synced(&mut self, remote_object_id: &str, checksum: &str) {
        self.remote_object_id = Some(remote_object_id.to_string());
        self.checksum = checksum.to_string();
        self.sync_status = SaveSyncStatus::Synced;
    }

    /// Returns true if the slot needs to be uploaded.
    pub fn needs_upload(&self) -> bool {
        matches!(
            self.sync_status,
            SaveSyncStatus::LocalOnly | SaveSyncStatus::PendingUpload
        )
    }

    /// Returns true if the slot has a conflict.
    pub fn has_conflict(&self) -> bool {
        self.sync_status == SaveSyncStatus::Conflict
    }
}

/// Result of a save sync operation.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
#[allow(dead_code)]
pub struct SaveSyncResult {
    pub package_name: String,
    pub slot_index: u32,
    pub success: bool,
    pub direction: SaveSyncDirection,
    pub error_message: Option<String>,
}

/// Direction of a save sync operation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SaveSyncDirection {
    Upload,
    Download,
}

/// Thread-safe cloud save manager.
pub struct CloudSaveManager {
    slots: Arc<Mutex<HashMap<String, SaveSlot>>>,
    max_slots_per_game: u32,
    max_slot_size_bytes: u64,
}

impl CloudSaveManager {
    pub fn new(max_slots_per_game: u32, max_slot_size_mb: u64) -> Self {
        Self {
            slots: Arc::new(Mutex::new(HashMap::new())),
            max_slots_per_game,
            max_slot_size_bytes: max_slot_size_mb * 1024 * 1024,
        }
    }

    /// Creates a new save slot.
    pub fn create_slot(
        &self,
        game_id: &str,
        package_name: &str,
        slot_index: u32,
        name: &str,
    ) -> Result<SaveSlot, String> {
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;

        // Check slot limit for this game
        let existing_count = slots
            .values()
            .filter(|s| s.package_name == package_name)
            .count();
        if existing_count >= self.max_slots_per_game as usize {
            return Err(format!(
                "Maximum {} save slots reached for {}",
                self.max_slots_per_game, package_name
            ));
        }

        let key = format!("{package_name}:{slot_index}");
        if slots.contains_key(&key) {
            return Err(format!("Save slot {slot_index} already exists"));
        }

        let slot = SaveSlot::new(game_id, package_name, slot_index, name);
        slots.insert(key, slot.clone());
        Ok(slot)
    }

    /// Gets a save slot by package name and slot index.
    pub fn get_slot(&self, package_name: &str, slot_index: u32) -> Option<SaveSlot> {
        let key = format!("{package_name}:{slot_index}");
        self.slots.lock().ok()?.get(&key).cloned()
    }

    /// Lists all save slots for a package.
    pub fn list_slots(&self, package_name: &str) -> Vec<SaveSlot> {
        match self.slots.lock() {
            Ok(slots) => {
                let mut result: Vec<SaveSlot> = slots
                    .values()
                    .filter(|s| s.package_name == package_name)
                    .cloned()
                    .collect();
                result.sort_by_key(|s| s.slot_index);
                result
            }
            Err(_) => Vec::new(),
        }
    }

    /// Lists all save slots across all games.
    pub fn list_all_slots(&self) -> Vec<SaveSlot> {
        match self.slots.lock() {
            Ok(slots) => slots.values().cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Deletes a save slot.
    pub fn delete_slot(&self, package_name: &str, slot_index: u32) -> Result<SaveSlot, String> {
        let key = format!("{package_name}:{slot_index}");
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;
        slots
            .remove(&key)
            .ok_or(format!("Save slot {slot_index} not found"))
    }

    /// Updates the local file info for a save slot.
    pub fn update_local_file(
        &self,
        package_name: &str,
        slot_index: u32,
        local_path: &str,
        size_bytes: u64,
        checksum: &str,
    ) -> Result<(), String> {
        if size_bytes > self.max_slot_size_bytes {
            return Err(format!(
                "Save file too large: {} bytes (max {} bytes)",
                size_bytes, self.max_slot_size_bytes
            ));
        }

        let key = format!("{package_name}:{slot_index}");
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;
        let slot = slots
            .get_mut(&key)
            .ok_or(format!("Save slot {slot_index} not found"))?;

        slot.local_path = Some(local_path.to_string());
        slot.size_bytes = size_bytes;
        slot.checksum = checksum.to_string();
        slot.mark_modified();
        Ok(())
    }

    /// Marks a slot as synced after successful upload.
    pub fn mark_synced(
        &self,
        package_name: &str,
        slot_index: u32,
        remote_object_id: &str,
        checksum: &str,
    ) -> Result<(), String> {
        let key = format!("{package_name}:{slot_index}");
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;
        let slot = slots
            .get_mut(&key)
            .ok_or(format!("Save slot {slot_index} not found"))?;
        slot.mark_synced(remote_object_id, checksum);
        Ok(())
    }

    /// Marks a slot as having a sync conflict.
    pub fn mark_conflict(&self, package_name: &str, slot_index: u32) -> Result<(), String> {
        let key = format!("{package_name}:{slot_index}");
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;
        let slot = slots
            .get_mut(&key)
            .ok_or(format!("Save slot {slot_index} not found"))?;
        slot.sync_status = SaveSyncStatus::Conflict;
        Ok(())
    }

    /// Resolves a conflict by choosing local or remote version.
    pub fn resolve_conflict(
        &self,
        package_name: &str,
        slot_index: u32,
        keep_local: bool,
    ) -> Result<SaveSyncDirection, String> {
        let key = format!("{package_name}:{slot_index}");
        let mut slots = self.slots.lock().map_err(|e| format!("Lock error: {e}"))?;
        let slot = slots
            .get_mut(&key)
            .ok_or(format!("Save slot {slot_index} not found"))?;

        if slot.sync_status != SaveSyncStatus::Conflict {
            return Err("Slot does not have a conflict".into());
        }

        if keep_local {
            slot.sync_status = SaveSyncStatus::PendingUpload;
            Ok(SaveSyncDirection::Upload)
        } else {
            slot.sync_status = SaveSyncStatus::PendingDownload;
            Ok(SaveSyncDirection::Download)
        }
    }

    /// Returns all slots that need to be uploaded.
    pub fn pending_uploads(&self) -> Vec<SaveSlot> {
        match self.slots.lock() {
            Ok(slots) => slots
                .values()
                .filter(|s| s.needs_upload())
                .cloned()
                .collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns all slots with conflicts.
    pub fn conflicts(&self) -> Vec<SaveSlot> {
        match self.slots.lock() {
            Ok(slots) => slots
                .values()
                .filter(|s| s.has_conflict())
                .cloned()
                .collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns the total size of all save slots.
    pub fn total_size_bytes(&self) -> u64 {
        self.slots
            .lock()
            .map(|s| s.values().map(|slot| slot.size_bytes).sum())
            .unwrap_or(0)
    }

    /// Returns the number of slots for a package.
    pub fn slot_count(&self, package_name: &str) -> usize {
        self.slots
            .lock()
            .map(|s| {
                s.values()
                    .filter(|slot| slot.package_name == package_name)
                    .count()
            })
            .unwrap_or(0)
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

    fn make_manager() -> CloudSaveManager {
        CloudSaveManager::new(5, 10) // 5 slots, 10 MB max
    }

    #[test]
    fn test_save_slot_new() {
        let slot = SaveSlot::new("game-1", "com.example.game", 0, "Slot 1");
        assert_eq!(slot.game_id, "game-1");
        assert_eq!(slot.package_name, "com.example.game");
        assert_eq!(slot.slot_index, 0);
        assert_eq!(slot.name, "Slot 1");
        assert_eq!(slot.sync_status, SaveSyncStatus::LocalOnly);
        assert!(slot.needs_upload());
        assert!(!slot.has_conflict());
    }

    #[test]
    fn test_save_slot_key() {
        let slot = SaveSlot::new("game-1", "com.example.game", 3, "Slot 3");
        assert_eq!(slot.key(), "com.example.game:3");
    }

    #[test]
    fn test_save_slot_mark_modified() {
        let mut slot = SaveSlot::new("game-1", "com.example.game", 0, "Slot 1");
        slot.sync_status = SaveSyncStatus::Synced;
        slot.mark_modified();
        assert_eq!(slot.sync_status, SaveSyncStatus::PendingUpload);
        assert!(slot.needs_upload());
    }

    #[test]
    fn test_save_slot_mark_synced() {
        let mut slot = SaveSlot::new("game-1", "com.example.game", 0, "Slot 1");
        slot.mark_synced("obj-123", "abc123");
        assert_eq!(slot.sync_status, SaveSyncStatus::Synced);
        assert_eq!(slot.remote_object_id, Some("obj-123".into()));
        assert_eq!(slot.checksum, "abc123");
        assert!(!slot.needs_upload());
    }

    #[test]
    fn test_manager_create_slot() {
        let manager = make_manager();
        let slot = manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .expect("Failed to create");
        assert_eq!(slot.slot_index, 0);
        assert_eq!(manager.slot_count("com.example.game"), 1);
    }

    #[test]
    fn test_manager_create_duplicate_slot() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();
        assert!(
            manager
                .create_slot("game-1", "com.example.game", 0, "Slot 1 Copy")
                .is_err()
        );
    }

    #[test]
    fn test_manager_slot_limit() {
        let manager = make_manager();
        for i in 0..5 {
            manager
                .create_slot("game-1", "com.example.game", i, &format!("Slot {i}"))
                .unwrap();
        }
        // 6th slot should fail
        assert!(
            manager
                .create_slot("game-1", "com.example.game", 5, "Slot 5")
                .is_err()
        );
    }

    #[test]
    fn test_manager_get_slot() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        let slot = manager
            .get_slot("com.example.game", 0)
            .expect("Slot not found");
        assert_eq!(slot.name, "Slot 1");
        assert!(manager.get_slot("com.example.game", 99).is_none());
    }

    #[test]
    fn test_manager_list_slots() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 2, "Slot 2")
            .unwrap();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 0")
            .unwrap();
        manager
            .create_slot("game-1", "com.example.game", 1, "Slot 1")
            .unwrap();

        let slots = manager.list_slots("com.example.game");
        assert_eq!(slots.len(), 3);
        // Should be sorted by slot_index
        assert_eq!(slots[0].slot_index, 0);
        assert_eq!(slots[1].slot_index, 1);
        assert_eq!(slots[2].slot_index, 2);
    }

    #[test]
    fn test_manager_delete_slot() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        let deleted = manager
            .delete_slot("com.example.game", 0)
            .expect("Failed to delete");
        assert_eq!(deleted.slot_index, 0);
        assert_eq!(manager.slot_count("com.example.game"), 0);
    }

    #[test]
    fn test_manager_update_local_file() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        manager
            .update_local_file("com.example.game", 0, "/saves/slot0.sav", 1024, "abc123")
            .expect("Failed to update");

        let slot = manager.get_slot("com.example.game", 0).unwrap();
        assert_eq!(slot.local_path, Some("/saves/slot0.sav".into()));
        assert_eq!(slot.size_bytes, 1024);
        assert_eq!(slot.sync_status, SaveSyncStatus::PendingUpload);
    }

    #[test]
    fn test_manager_update_local_file_too_large() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        // 11 MB > 10 MB limit
        let result = manager.update_local_file(
            "com.example.game",
            0,
            "/saves/slot0.sav",
            11 * 1024 * 1024,
            "abc123",
        );
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("too large"));
    }

    #[test]
    fn test_manager_mark_synced() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        manager
            .mark_synced("com.example.game", 0, "obj-123", "abc123")
            .expect("Failed to mark synced");

        let slot = manager.get_slot("com.example.game", 0).unwrap();
        assert_eq!(slot.sync_status, SaveSyncStatus::Synced);
        assert!(!slot.needs_upload());
    }

    #[test]
    fn test_manager_conflict_resolution() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();
        manager.mark_conflict("com.example.game", 0).unwrap();

        assert!(
            manager
                .get_slot("com.example.game", 0)
                .unwrap()
                .has_conflict()
        );
        assert_eq!(manager.conflicts().len(), 1);

        // Resolve keeping local
        let direction = manager
            .resolve_conflict("com.example.game", 0, true)
            .expect("Failed to resolve");
        assert_eq!(direction, SaveSyncDirection::Upload);
        assert_eq!(
            manager.get_slot("com.example.game", 0).unwrap().sync_status,
            SaveSyncStatus::PendingUpload
        );
    }

    #[test]
    fn test_manager_resolve_conflict_keep_remote() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();
        manager.mark_conflict("com.example.game", 0).unwrap();

        let direction = manager
            .resolve_conflict("com.example.game", 0, false)
            .expect("Failed to resolve");
        assert_eq!(direction, SaveSyncDirection::Download);
        assert_eq!(
            manager.get_slot("com.example.game", 0).unwrap().sync_status,
            SaveSyncStatus::PendingDownload
        );
    }

    #[test]
    fn test_manager_resolve_non_conflict() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 1")
            .unwrap();

        assert!(
            manager
                .resolve_conflict("com.example.game", 0, true)
                .is_err()
        );
    }

    #[test]
    fn test_manager_pending_uploads() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 0")
            .unwrap();
        manager
            .create_slot("game-1", "com.example.game", 1, "Slot 1")
            .unwrap();
        manager
            .mark_synced("com.example.game", 1, "obj-1", "abc")
            .unwrap();

        let pending = manager.pending_uploads();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].slot_index, 0);
    }

    #[test]
    fn test_manager_total_size() {
        let manager = make_manager();
        manager
            .create_slot("game-1", "com.example.game", 0, "Slot 0")
            .unwrap();
        manager
            .create_slot("game-1", "com.example.game", 1, "Slot 1")
            .unwrap();
        manager
            .update_local_file("com.example.game", 0, "/a.sav", 1000, "a")
            .unwrap();
        manager
            .update_local_file("com.example.game", 1, "/b.sav", 2000, "b")
            .unwrap();

        assert_eq!(manager.total_size_bytes(), 3000);
    }

    #[test]
    fn test_save_sync_status_serialization() {
        assert_eq!(
            serde_json::to_string(&SaveSyncStatus::LocalOnly).unwrap(),
            "\"localOnly\""
        );
        assert_eq!(
            serde_json::to_string(&SaveSyncStatus::Synced).unwrap(),
            "\"synced\""
        );
        assert_eq!(
            serde_json::to_string(&SaveSyncStatus::Conflict).unwrap(),
            "\"conflict\""
        );
    }

    #[test]
    fn test_save_slot_serialization() {
        let slot = SaveSlot::new("game-1", "com.example.game", 0, "Slot 1");
        let json = serde_json::to_string(&slot).expect("Failed to serialize");
        assert!(json.contains("gameId"));
        assert!(json.contains("packageName"));
        assert!(json.contains("slotIndex"));
        assert!(json.contains("syncStatus"));

        let deserialized: SaveSlot = serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
    }

    #[test]
    fn test_save_sync_result_serialization() {
        let result = SaveSyncResult {
            package_name: "com.example.game".into(),
            slot_index: 0,
            success: true,
            direction: SaveSyncDirection::Upload,
            error_message: None,
        };

        let json = serde_json::to_string(&result).expect("Failed to serialize");
        assert!(json.contains("\"success\":true"));
        assert!(json.contains("\"direction\":\"upload\""));
    }
}
