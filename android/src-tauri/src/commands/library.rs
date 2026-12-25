use tauri::State;

use crate::android::intent_launcher::{LaunchConfig, LaunchResult, launch_app};
use crate::app_category::{AppCategory, AppMetadata, ContentType, PermissionGroups};
use crate::game_library::{GameLibrary, LibraryEntry};
use crate::playtime_tracker::{PlaytimeSession, PlaytimeSummary, PlaytimeTracker};

/// Managed game library state.
pub struct ManagedGameLibrary(pub GameLibrary);

/// Managed playtime tracker state.
pub struct ManagedPlaytimeTracker(pub PlaytimeTracker);

// === Library Commands ===

#[tauri::command]
pub fn library_add_entry(
    library: State<ManagedGameLibrary>,
    entry: LibraryEntry,
) -> Result<(), String> {
    library.0.add(entry)
}

#[tauri::command]
pub fn library_remove_entry(
    library: State<ManagedGameLibrary>,
    package_name: String,
) -> Result<LibraryEntry, String> {
    library.0.remove(&package_name)
}

#[tauri::command]
pub fn library_get_entry(
    library: State<ManagedGameLibrary>,
    package_name: String,
) -> Option<LibraryEntry> {
    library.0.get(&package_name)
}

#[tauri::command]
pub fn library_list_entries(library: State<ManagedGameLibrary>) -> Vec<LibraryEntry> {
    library.0.list()
}

#[tauri::command]
pub fn library_list_recent(library: State<ManagedGameLibrary>) -> Vec<LibraryEntry> {
    library.0.list_recent()
}

#[tauri::command]
pub fn library_contains(library: State<ManagedGameLibrary>, package_name: String) -> bool {
    library.0.contains(&package_name)
}

#[tauri::command]
pub fn library_count(library: State<ManagedGameLibrary>) -> usize {
    library.0.count()
}

#[tauri::command]
pub fn library_update_version(
    library: State<ManagedGameLibrary>,
    package_name: String,
    version_code: i64,
    version_name: String,
) -> Result<(), String> {
    library
        .0
        .update_version(&package_name, version_code, &version_name)
}

#[tauri::command]
pub fn library_set_launch_config(
    library: State<ManagedGameLibrary>,
    package_name: String,
    config: LaunchConfig,
) -> Result<(), String> {
    library.0.set_launch_config(&package_name, config)
}

// === Launch Commands ===

#[tauri::command]
pub fn launch_game(
    library: State<ManagedGameLibrary>,
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
    game_id: String,
) -> LaunchResult {
    // Get the launch config from the library, or build a default one
    let config = library
        .0
        .get(&package_name)
        .and_then(|e| e.launch_config)
        .unwrap_or_else(|| LaunchConfig {
            package_name: package_name.clone(),
            activity_name: None,
            intent_uri: None,
            extras: vec![],
        });

    let result = launch_app(&config);

    if result.success {
        // Record the launch and start a playtime session
        let _ = library.0.record_launch(&package_name);
        let _ = playtime.0.start_session(&package_name, &game_id);
    }

    result
}

#[tauri::command]
pub fn launch_game_with_config(config: LaunchConfig, _game_id: String) -> LaunchResult {
    launch_app(&config)
}

#[tauri::command]
pub fn stop_game(
    library: State<ManagedGameLibrary>,
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
) -> Result<PlaytimeSession, String> {
    let session = playtime.0.end_session(&package_name)?;
    let _ = library.0.add_playtime(&package_name, session.seconds);
    Ok(session)
}

// === Playtime Commands ===

#[tauri::command]
pub fn playtime_start_session(
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
    game_id: String,
) -> Result<PlaytimeSession, String> {
    playtime.0.start_session(&package_name, &game_id)
}

#[tauri::command]
pub fn playtime_end_session(
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
) -> Result<PlaytimeSession, String> {
    playtime.0.end_session(&package_name)
}

#[tauri::command]
pub fn playtime_get_active_session(
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
) -> Option<PlaytimeSession> {
    playtime.0.get_active_session(&package_name)
}

#[tauri::command]
pub fn playtime_is_active(playtime: State<ManagedPlaytimeTracker>, package_name: String) -> bool {
    playtime.0.is_active(&package_name)
}

#[tauri::command]
pub fn playtime_get_summary(
    playtime: State<ManagedPlaytimeTracker>,
    package_name: String,
) -> PlaytimeSummary {
    playtime.0.get_summary(&package_name)
}

#[tauri::command]
pub fn playtime_list_active_sessions(
    playtime: State<ManagedPlaytimeTracker>,
) -> Vec<PlaytimeSession> {
    playtime.0.list_active_sessions()
}

#[tauri::command]
pub fn playtime_end_all_sessions(playtime: State<ManagedPlaytimeTracker>) -> Vec<PlaytimeSession> {
    playtime.0.end_all_sessions()
}

#[tauri::command]
pub fn playtime_cleanup_old_sessions(
    playtime: State<ManagedPlaytimeTracker>,
    older_than_days: u32,
) -> usize {
    playtime.0.cleanup_old_sessions(older_than_days)
}

#[tauri::command]
pub fn library_get_by_game_id(
    library: State<ManagedGameLibrary>,
    game_id: String,
) -> Option<LibraryEntry> {
    library.0.get_by_game_id(&game_id)
}

#[tauri::command]
pub fn library_total_playtime(library: State<ManagedGameLibrary>) -> u64 {
    library.0.total_playtime_seconds()
}

#[tauri::command]
pub fn library_check_update(
    library: State<ManagedGameLibrary>,
    package_name: String,
    available_version_code: i64,
) -> Result<bool, String> {
    let entry = library
        .0
        .get(&package_name)
        .ok_or(format!("Package {package_name} not in library"))?;
    Ok(entry.has_update(available_version_code))
}

// === App/Category Commands ===

#[tauri::command]
pub fn library_list_games(library: State<ManagedGameLibrary>) -> Vec<LibraryEntry> {
    library.0.list_games()
}

#[tauri::command]
pub fn library_list_apps(library: State<ManagedGameLibrary>) -> Vec<LibraryEntry> {
    library.0.list_apps()
}

#[tauri::command]
pub fn library_list_by_category(
    library: State<ManagedGameLibrary>,
    category: AppCategory,
) -> Vec<LibraryEntry> {
    library.0.list_by_category(category)
}

#[tauri::command]
pub fn library_set_content_type(
    library: State<ManagedGameLibrary>,
    package_name: String,
    content_type: ContentType,
) -> Result<(), String> {
    library.0.set_content_type(&package_name, content_type)
}

#[tauri::command]
pub fn library_set_category(
    library: State<ManagedGameLibrary>,
    package_name: String,
    category: AppCategory,
) -> Result<(), String> {
    library.0.set_category(&package_name, category)
}

#[tauri::command]
pub fn library_set_permissions(
    library: State<ManagedGameLibrary>,
    package_name: String,
    permissions: Vec<String>,
) -> Result<(), String> {
    library.0.set_permissions(&package_name, permissions)
}

#[tauri::command]
pub fn get_app_categories() -> Vec<AppCategory> {
    AppCategory::all().to_vec()
}

#[tauri::command]
pub fn get_category_display_name(category: AppCategory) -> String {
    category.display_name().to_string()
}

#[tauri::command]
pub fn get_permission_groups(
    library: State<ManagedGameLibrary>,
    package_name: String,
) -> Result<PermissionGroups, String> {
    let entry = library
        .0
        .get(&package_name)
        .ok_or(format!("Package {package_name} not in library"))?;

    let meta = AppMetadata {
        android_permissions: entry.android_permissions,
        ..Default::default()
    };
    Ok(meta.grouped_permissions())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_managed_game_library() {
        let lib = ManagedGameLibrary(GameLibrary::new());
        let entry = LibraryEntry::new("game-1", "com.example.game", "Test", 1, "1.0.0");
        lib.0.add(entry).expect("Failed to add");
        assert_eq!(lib.0.count(), 1);
    }

    #[test]
    fn test_managed_playtime_tracker() {
        let tracker = ManagedPlaytimeTracker(PlaytimeTracker::new());
        tracker
            .0
            .start_session("com.example.game", "game-1")
            .expect("Failed to start");
        assert!(tracker.0.is_active("com.example.game"));
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_launch_game_with_config_non_android() {
        let config = LaunchConfig {
            package_name: "com.example.game".into(),
            activity_name: Some(".MainActivity".into()),
            intent_uri: None,
            extras: vec![],
        };
        let result = launch_game_with_config(config, "game-1".into());
        assert!(!result.success);
    }
}
