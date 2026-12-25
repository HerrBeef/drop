use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use crate::app_category::{AppCategory, ContentType};

/// An installed game/app in the user's library.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryEntry {
    pub game_id: String,
    pub package_name: String,
    pub name: String,
    pub version_code: i64,
    pub version_name: String,
    pub icon_path: Option<String>,
    pub installed_at: i64,
    pub last_launched_at: Option<i64>,
    pub total_playtime_seconds: u64,
    pub launch_config: Option<crate::android::intent_launcher::LaunchConfig>,
    #[serde(default)]
    pub content_type: Option<ContentType>,
    #[serde(default)]
    pub category: Option<AppCategory>,
    #[serde(default)]
    pub android_permissions: Vec<String>,
}

impl LibraryEntry {
    #[allow(dead_code)]
    pub fn new(
        game_id: &str,
        package_name: &str,
        name: &str,
        version_code: i64,
        version_name: &str,
    ) -> Self {
        Self {
            game_id: game_id.to_string(),
            package_name: package_name.to_string(),
            name: name.to_string(),
            version_code,
            version_name: version_name.to_string(),
            icon_path: None,
            installed_at: current_timestamp(),
            last_launched_at: None,
            total_playtime_seconds: 0,
            launch_config: None,
            content_type: None,
            category: None,
            android_permissions: Vec::new(),
        }
    }

    /// Records a launch of this entry.
    pub fn record_launch(&mut self) {
        self.last_launched_at = Some(current_timestamp());
    }

    /// Adds playtime to this entry.
    pub fn add_playtime(&mut self, seconds: u64) {
        self.total_playtime_seconds += seconds;
    }

    /// Returns true if an update is available.
    pub fn has_update(&self, available_version_code: i64) -> bool {
        available_version_code > self.version_code
    }
}

/// Thread-safe game library manager.
pub struct GameLibrary {
    entries: Arc<Mutex<HashMap<String, LibraryEntry>>>,
}

impl Default for GameLibrary {
    fn default() -> Self {
        Self::new()
    }
}

impl GameLibrary {
    pub fn new() -> Self {
        Self {
            entries: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// Adds a game to the library.
    pub fn add(&self, entry: LibraryEntry) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let key = entry.package_name.clone();
        if entries.contains_key(&key) {
            return Err(format!("Package {} already in library", entry.package_name));
        }
        entries.insert(key, entry);
        Ok(())
    }

    /// Removes a game from the library by package name.
    pub fn remove(&self, package_name: &str) -> Result<LibraryEntry, String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        entries
            .remove(package_name)
            .ok_or(format!("Package {package_name} not in library"))
    }

    /// Gets a library entry by package name.
    pub fn get(&self, package_name: &str) -> Option<LibraryEntry> {
        self.entries.lock().ok()?.get(package_name).cloned()
    }

    /// Gets a library entry by game ID.
    pub fn get_by_game_id(&self, game_id: &str) -> Option<LibraryEntry> {
        self.entries
            .lock()
            .ok()?
            .values()
            .find(|e| e.game_id == game_id)
            .cloned()
    }

    /// Lists all library entries.
    pub fn list(&self) -> Vec<LibraryEntry> {
        match self.entries.lock() {
            Ok(entries) => entries.values().cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns the number of entries in the library.
    pub fn count(&self) -> usize {
        self.entries.lock().map(|e| e.len()).unwrap_or(0)
    }

    /// Checks if a package is in the library.
    pub fn contains(&self, package_name: &str) -> bool {
        self.entries
            .lock()
            .map(|e| e.contains_key(package_name))
            .unwrap_or(false)
    }

    /// Records a launch for a package.
    pub fn record_launch(&self, package_name: &str) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.record_launch();
        Ok(())
    }

    /// Adds playtime to a package's entry.
    pub fn add_playtime(&self, package_name: &str, seconds: u64) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.add_playtime(seconds);
        Ok(())
    }

    /// Updates the version info for a package (after an update).
    pub fn update_version(
        &self,
        package_name: &str,
        version_code: i64,
        version_name: &str,
    ) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.version_code = version_code;
        entry.version_name = version_name.to_string();
        Ok(())
    }

    /// Sets the launch config for a package.
    pub fn set_launch_config(
        &self,
        package_name: &str,
        config: crate::android::intent_launcher::LaunchConfig,
    ) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.launch_config = Some(config);
        Ok(())
    }

    /// Returns entries sorted by last launched time (most recent first).
    pub fn list_recent(&self) -> Vec<LibraryEntry> {
        let mut entries = self.list();
        entries.sort_by(|a, b| {
            b.last_launched_at
                .unwrap_or(0)
                .cmp(&a.last_launched_at.unwrap_or(0))
        });
        entries
    }

    /// Returns entries with available updates.
    #[allow(dead_code)]
    pub fn list_with_updates(
        &self,
        available_versions: &HashMap<String, i64>,
    ) -> Vec<LibraryEntry> {
        self.list()
            .into_iter()
            .filter(|e| {
                available_versions
                    .get(&e.package_name)
                    .map(|v| e.has_update(*v))
                    .unwrap_or(false)
            })
            .collect()
    }

    /// Returns total playtime across all entries.
    pub fn total_playtime_seconds(&self) -> u64 {
        self.entries
            .lock()
            .map(|e| e.values().map(|entry| entry.total_playtime_seconds).sum())
            .unwrap_or(0)
    }

    /// Lists only game entries (Game or Emulator content type).
    pub fn list_games(&self) -> Vec<LibraryEntry> {
        self.list()
            .into_iter()
            .filter(|e| e.content_type.map(|t| t.is_game_section()).unwrap_or(true))
            .collect()
    }

    /// Lists only application entries (Application content type).
    pub fn list_apps(&self) -> Vec<LibraryEntry> {
        self.list()
            .into_iter()
            .filter(|e| e.content_type.map(|t| t.is_app_section()).unwrap_or(false))
            .collect()
    }

    /// Lists entries by category.
    pub fn list_by_category(&self, category: AppCategory) -> Vec<LibraryEntry> {
        self.list()
            .into_iter()
            .filter(|e| e.category == Some(category))
            .collect()
    }

    /// Sets the content type for an entry.
    pub fn set_content_type(
        &self,
        package_name: &str,
        content_type: ContentType,
    ) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.content_type = Some(content_type);
        Ok(())
    }

    /// Sets the category for an entry.
    pub fn set_category(&self, package_name: &str, category: AppCategory) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.category = Some(category);
        Ok(())
    }

    /// Sets the Android permissions for an entry.
    pub fn set_permissions(
        &self,
        package_name: &str,
        permissions: Vec<String>,
    ) -> Result<(), String> {
        let mut entries = self
            .entries
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        let entry = entries
            .get_mut(package_name)
            .ok_or(format!("Package {package_name} not in library"))?;
        entry.android_permissions = permissions;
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

    fn make_entry(package_name: &str) -> LibraryEntry {
        LibraryEntry::new("game-1", package_name, "Test Game", 1, "1.0.0")
    }

    #[test]
    fn test_library_entry_new() {
        let entry = LibraryEntry::new("game-1", "com.example.game", "Test Game", 42, "1.2.0");
        assert_eq!(entry.game_id, "game-1");
        assert_eq!(entry.package_name, "com.example.game");
        assert_eq!(entry.name, "Test Game");
        assert_eq!(entry.version_code, 42);
        assert_eq!(entry.version_name, "1.2.0");
        assert!(entry.installed_at > 0);
        assert!(entry.last_launched_at.is_none());
        assert_eq!(entry.total_playtime_seconds, 0);
    }

    #[test]
    fn test_library_entry_record_launch() {
        let mut entry = make_entry("com.example.game");
        assert!(entry.last_launched_at.is_none());
        entry.record_launch();
        assert!(entry.last_launched_at.is_some());
    }

    #[test]
    fn test_library_entry_add_playtime() {
        let mut entry = make_entry("com.example.game");
        entry.add_playtime(60);
        entry.add_playtime(120);
        assert_eq!(entry.total_playtime_seconds, 180);
    }

    #[test]
    fn test_library_entry_has_update() {
        let entry = make_entry("com.example.game");
        assert!(!entry.has_update(1));
        assert!(entry.has_update(2));
        assert!(!entry.has_update(0));
    }

    #[test]
    fn test_library_add_and_get() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game"))
            .expect("Failed to add");

        let entry = lib.get("com.example.game").expect("Entry not found");
        assert_eq!(entry.package_name, "com.example.game");
        assert_eq!(lib.count(), 1);
    }

    #[test]
    fn test_library_add_duplicate() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();
        assert!(lib.add(make_entry("com.example.game")).is_err());
    }

    #[test]
    fn test_library_remove() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        let removed = lib.remove("com.example.game").expect("Failed to remove");
        assert_eq!(removed.package_name, "com.example.game");
        assert_eq!(lib.count(), 0);
    }

    #[test]
    fn test_library_remove_not_found() {
        let lib = GameLibrary::new();
        assert!(lib.remove("com.example.nonexistent").is_err());
    }

    #[test]
    fn test_library_contains() {
        let lib = GameLibrary::new();
        assert!(!lib.contains("com.example.game"));
        lib.add(make_entry("com.example.game")).unwrap();
        assert!(lib.contains("com.example.game"));
    }

    #[test]
    fn test_library_get_by_game_id() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        let entry = lib.get_by_game_id("game-1").expect("Entry not found");
        assert_eq!(entry.package_name, "com.example.game");

        assert!(lib.get_by_game_id("nonexistent").is_none());
    }

    #[test]
    fn test_library_list() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.a")).unwrap();
        lib.add(make_entry("com.example.b")).unwrap();

        let entries = lib.list();
        assert_eq!(entries.len(), 2);
    }

    #[test]
    fn test_library_record_launch() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        lib.record_launch("com.example.game")
            .expect("Failed to record");
        let entry = lib.get("com.example.game").unwrap();
        assert!(entry.last_launched_at.is_some());
    }

    #[test]
    fn test_library_add_playtime() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        lib.add_playtime("com.example.game", 300)
            .expect("Failed to add playtime");
        lib.add_playtime("com.example.game", 200)
            .expect("Failed to add playtime");

        let entry = lib.get("com.example.game").unwrap();
        assert_eq!(entry.total_playtime_seconds, 500);
    }

    #[test]
    fn test_library_update_version() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        lib.update_version("com.example.game", 2, "1.1.0")
            .expect("Failed to update");
        let entry = lib.get("com.example.game").unwrap();
        assert_eq!(entry.version_code, 2);
        assert_eq!(entry.version_name, "1.1.0");
    }

    #[test]
    fn test_library_list_recent() {
        let lib = GameLibrary::new();

        // Create entries with explicit timestamps to avoid race conditions
        let mut entry_a = make_entry("com.example.a");
        entry_a.last_launched_at = Some(2000);
        let mut entry_b = make_entry("com.example.b");
        entry_b.last_launched_at = Some(1000);

        lib.add(entry_a).unwrap();
        lib.add(entry_b).unwrap();

        let recent = lib.list_recent();
        assert_eq!(recent.len(), 2);
        // Most recently launched (higher timestamp) should be first
        assert_eq!(recent[0].package_name, "com.example.a");
        assert_eq!(recent[1].package_name, "com.example.b");
    }

    #[test]
    fn test_library_list_recent_never_launched_last() {
        let lib = GameLibrary::new();

        let mut entry_a = make_entry("com.example.a");
        entry_a.last_launched_at = Some(1000);
        let entry_b = make_entry("com.example.b"); // never launched

        lib.add(entry_a).unwrap();
        lib.add(entry_b).unwrap();

        let recent = lib.list_recent();
        assert_eq!(recent.len(), 2);
        // Previously launched should come before never-launched
        assert_eq!(recent[0].package_name, "com.example.a");
        assert_eq!(recent[1].package_name, "com.example.b");
    }

    #[test]
    fn test_library_list_with_updates() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.a")).unwrap(); // version_code = 1
        lib.add(make_entry("com.example.b")).unwrap(); // version_code = 1

        let mut available = HashMap::new();
        available.insert("com.example.a".to_string(), 2); // update available
        available.insert("com.example.b".to_string(), 1); // no update

        let with_updates = lib.list_with_updates(&available);
        assert_eq!(with_updates.len(), 1);
        assert_eq!(with_updates[0].package_name, "com.example.a");
    }

    #[test]
    fn test_library_total_playtime() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.a")).unwrap();
        lib.add(make_entry("com.example.b")).unwrap();

        lib.add_playtime("com.example.a", 100).unwrap();
        lib.add_playtime("com.example.b", 200).unwrap();

        assert_eq!(lib.total_playtime_seconds(), 300);
    }

    #[test]
    fn test_library_entry_serialization() {
        let entry = make_entry("com.example.game");
        let json = serde_json::to_string(&entry).expect("Failed to serialize");
        assert!(json.contains("packageName"));
        assert!(json.contains("versionCode"));
        assert!(json.contains("versionName"));
        assert!(json.contains("installedAt"));
        assert!(json.contains("totalPlaytimeSeconds"));

        let deserialized: LibraryEntry =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
    }

    #[test]
    fn test_library_list_games() {
        let lib = GameLibrary::new();

        let mut game = make_entry("com.example.game");
        game.content_type = Some(ContentType::Game);
        let mut app = make_entry("com.example.app");
        app.content_type = Some(ContentType::Application);
        let mut emulator = make_entry("com.example.emu");
        emulator.content_type = Some(ContentType::Emulator);
        let default_entry = make_entry("com.example.default"); // No content type = game

        lib.add(game).unwrap();
        lib.add(app).unwrap();
        lib.add(emulator).unwrap();
        lib.add(default_entry).unwrap();

        let games = lib.list_games();
        assert_eq!(games.len(), 3); // game, emulator, default
        assert!(!games.iter().any(|e| e.package_name == "com.example.app"));
    }

    #[test]
    fn test_library_list_apps() {
        let lib = GameLibrary::new();

        let mut game = make_entry("com.example.game");
        game.content_type = Some(ContentType::Game);
        let mut app = make_entry("com.example.app");
        app.content_type = Some(ContentType::Application);
        let mut tool = make_entry("com.example.tool");
        tool.content_type = Some(ContentType::Application);

        lib.add(game).unwrap();
        lib.add(app).unwrap();
        lib.add(tool).unwrap();

        let apps = lib.list_apps();
        assert_eq!(apps.len(), 2);
        assert!(
            apps.iter()
                .all(|e| e.content_type == Some(ContentType::Application))
        );
    }

    #[test]
    fn test_library_list_by_category() {
        let lib = GameLibrary::new();

        let mut tool = make_entry("com.example.tool");
        tool.category = Some(AppCategory::Tool);
        let mut game = make_entry("com.example.game");
        game.category = Some(AppCategory::Game);
        let mut utility = make_entry("com.example.util");
        utility.category = Some(AppCategory::Utility);

        lib.add(tool).unwrap();
        lib.add(game).unwrap();
        lib.add(utility).unwrap();

        let tools = lib.list_by_category(AppCategory::Tool);
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0].package_name, "com.example.tool");

        let games = lib.list_by_category(AppCategory::Game);
        assert_eq!(games.len(), 1);
    }

    #[test]
    fn test_library_set_content_type() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.app")).unwrap();

        lib.set_content_type("com.example.app", ContentType::Application)
            .expect("Failed to set");
        let entry = lib.get("com.example.app").unwrap();
        assert_eq!(entry.content_type, Some(ContentType::Application));
    }

    #[test]
    fn test_library_set_category() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.app")).unwrap();

        lib.set_category("com.example.app", AppCategory::Productivity)
            .expect("Failed to set");
        let entry = lib.get("com.example.app").unwrap();
        assert_eq!(entry.category, Some(AppCategory::Productivity));
    }

    #[test]
    fn test_library_set_permissions() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.app")).unwrap();

        let perms = vec![
            "android.permission.INTERNET".to_string(),
            "android.permission.CAMERA".to_string(),
        ];
        lib.set_permissions("com.example.app", perms.clone())
            .expect("Failed to set");
        let entry = lib.get("com.example.app").unwrap();
        assert_eq!(entry.android_permissions, perms);
    }

    #[test]
    fn test_library_set_launch_config() {
        let lib = GameLibrary::new();
        lib.add(make_entry("com.example.game")).unwrap();

        let config = crate::android::intent_launcher::LaunchConfig {
            package_name: "com.example.game".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };

        lib.set_launch_config("com.example.game", config)
            .expect("Failed to set config");
        let entry = lib.get("com.example.game").unwrap();
        assert!(entry.launch_config.is_some());
        assert_eq!(
            entry.launch_config.unwrap().activity_name,
            Some(".MainActivity".into())
        );
    }
}
