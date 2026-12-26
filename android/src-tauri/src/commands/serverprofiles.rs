use tauri::State;

use crate::server_profile_manager::{ServerProfile, ServerProfileExport, ServerProfileManager};

/// Managed server profile manager state.
pub struct ManagedServerProfileManager(pub std::sync::Mutex<ServerProfileManager>);

/// List all server profiles.
#[tauri::command]
pub fn server_profiles_list(
    manager: State<ManagedServerProfileManager>,
) -> Result<Vec<ServerProfile>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.list())
}

/// Get a specific server profile by alias.
#[tauri::command]
pub fn server_profiles_get(
    manager: State<ManagedServerProfileManager>,
    alias: String,
) -> Result<Option<ServerProfile>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.get(&alias).cloned())
}

/// Get the currently active server profile.
#[tauri::command]
pub fn server_profiles_get_active(
    manager: State<ManagedServerProfileManager>,
) -> Result<Option<ServerProfile>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.get_active().cloned())
}

/// Get the active profile's alias.
#[tauri::command]
pub fn server_profiles_get_active_alias(
    manager: State<ManagedServerProfileManager>,
) -> Result<Option<String>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.get_active_alias().map(|s| s.to_string()))
}

/// Add a new server profile.
#[tauri::command]
pub fn server_profiles_add(
    manager: State<ManagedServerProfileManager>,
    alias: String,
    name: String,
    url: String,
) -> Result<ServerProfile, String> {
    let profile = ServerProfile::new(&alias, &name, &url);
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.add(profile)
}

/// Update an existing server profile.
#[tauri::command]
pub fn server_profiles_update(
    manager: State<ManagedServerProfileManager>,
    alias: String,
    name: Option<String>,
    url: Option<String>,
    auth_token: Option<String>,
    client_id: Option<String>,
) -> Result<ServerProfile, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.update(&alias, name, url, auth_token.map(Some), client_id.map(Some))
}

/// Set authentication credentials for a profile.
#[tauri::command]
pub fn server_profiles_set_auth(
    manager: State<ManagedServerProfileManager>,
    alias: String,
    auth_token: String,
    client_id: String,
) -> Result<ServerProfile, String> {
    if auth_token.is_empty() {
        return Err("Auth token cannot be empty".into());
    }
    if client_id.is_empty() {
        return Err("Client ID cannot be empty".into());
    }
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.update(
        &alias,
        None,
        None,
        Some(Some(auth_token)),
        Some(Some(client_id)),
    )
}

/// Clear authentication credentials for a profile.
#[tauri::command]
pub fn server_profiles_clear_auth(
    manager: State<ManagedServerProfileManager>,
    alias: String,
) -> Result<ServerProfile, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.update(&alias, None, None, Some(None), Some(None))
}

/// Remove a server profile.
#[tauri::command]
pub fn server_profiles_remove(
    manager: State<ManagedServerProfileManager>,
    alias: String,
) -> Result<ServerProfile, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.remove(&alias)
}

/// Set the active server profile.
#[tauri::command]
pub fn server_profiles_set_active(
    manager: State<ManagedServerProfileManager>,
    alias: String,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.set_active(&alias)
}

/// Get the count of server profiles.
#[tauri::command]
pub fn server_profiles_count(manager: State<ManagedServerProfileManager>) -> Result<usize, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.count())
}

/// Check if a profile exists.
#[tauri::command]
pub fn server_profiles_exists(
    manager: State<ManagedServerProfileManager>,
    alias: String,
) -> Result<bool, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.exists(&alias))
}

/// Export all profiles (excludes auth tokens for security).
#[tauri::command]
pub fn server_profiles_export(
    manager: State<ManagedServerProfileManager>,
) -> Result<Vec<ServerProfileExport>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.export())
}

/// Import profiles from exported data.
#[tauri::command]
pub fn server_profiles_import(
    manager: State<ManagedServerProfileManager>,
    profiles: Vec<ServerProfileExport>,
) -> Result<usize, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    m.import(profiles)
}

/// Clear all server profiles.
#[tauri::command]
pub fn server_profiles_clear_all(
    manager: State<ManagedServerProfileManager>,
) -> Result<usize, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock server profile manager: {e}"))?;
    Ok(m.clear_all())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manager_operations() {
        let manager =
            ManagedServerProfileManager(std::sync::Mutex::new(ServerProfileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        assert_eq!(m.count(), 0);
        assert!(m.get_active_alias().is_none());

        // Add first profile (becomes active)
        let p1 = m
            .add(ServerProfile::new("main", "Main", "https://a.com"))
            .expect("add failed");
        assert_eq!(p1.alias, "main");
        assert_eq!(m.count(), 1);
        assert_eq!(m.get_active_alias(), Some("main"));

        // Add second profile
        m.add(ServerProfile::new("home", "Home", "https://b.com"))
            .expect("add failed");
        assert_eq!(m.count(), 2);
        assert_eq!(m.get_active_alias(), Some("main")); // Still main

        // Switch active
        m.set_active("home").expect("set_active failed");
        assert_eq!(m.get_active_alias(), Some("home"));

        // Update
        let updated = m
            .update("home", Some("Home Server".into()), None, None, None)
            .expect("update failed");
        assert_eq!(updated.name, "Home Server");

        // Remove
        m.remove("main").expect("remove failed");
        assert_eq!(m.count(), 1);
        assert!(!m.exists("main"));
    }

    #[test]
    fn test_manager_export_import() {
        let manager =
            ManagedServerProfileManager(std::sync::Mutex::new(ServerProfileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        m.add(ServerProfile::new("main", "Main", "https://a.com"))
            .expect("add failed");
        m.add(ServerProfile::new("home", "Home", "https://b.com"))
            .expect("add failed");

        let exported = m.export();
        assert_eq!(exported.len(), 2);

        // Clear and re-import
        m.clear_all();
        assert_eq!(m.count(), 0);

        let imported = m.import(exported).expect("import failed");
        assert_eq!(imported, 2);
        assert_eq!(m.count(), 2);
    }

    #[test]
    fn test_manager_auth_operations() {
        let manager =
            ManagedServerProfileManager(std::sync::Mutex::new(ServerProfileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        m.add(ServerProfile::new("main", "Main", "https://a.com"))
            .expect("add failed");

        // Set auth
        let p = m
            .update(
                "main",
                None,
                None,
                Some(Some("token".into())),
                Some(Some("client-1".into())),
            )
            .expect("update failed");
        assert!(p.is_authenticated());

        // Clear auth
        let p = m
            .update("main", None, None, Some(None), Some(None))
            .expect("update failed");
        assert!(!p.is_authenticated());
    }

    #[test]
    fn test_profile_validation() {
        // Valid
        let p = ServerProfile::new("main", "Main", "https://example.com");
        assert!(p.validate().is_ok());

        // Invalid alias
        let p = ServerProfile::new("", "Main", "https://example.com");
        assert!(p.validate().is_err());

        let p = ServerProfile::new("invalid alias!", "Main", "https://example.com");
        assert!(p.validate().is_err());

        // Invalid URL
        let p = ServerProfile::new("main", "Main", "not-a-url");
        assert!(p.validate().is_err());

        let p = ServerProfile::new("main", "Main", "ftp://example.com");
        assert!(p.validate().is_err());
    }
}
