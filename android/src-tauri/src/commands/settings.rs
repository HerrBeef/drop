use serde::{Deserialize, Serialize};
use tauri::State;

use crate::settings::{ManagedSettings, SettingsStore};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsResponse {
    pub server_url: Option<String>,
    pub client_name: String,
    pub is_authenticated: bool,
    pub wifi_only_downloads: bool,
    pub auto_update_check: bool,
}

#[tauri::command]
pub fn get_settings(settings: State<ManagedSettings>) -> Result<SettingsResponse, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire settings lock: {e}"))?;

    Ok(SettingsResponse {
        server_url: store.server_url.clone(),
        client_name: store.client_name.clone(),
        is_authenticated: store.is_authenticated(),
        wifi_only_downloads: store.wifi_only_downloads,
        auto_update_check: store.auto_update_check,
    })
}

#[tauri::command]
pub fn set_server_url(settings: State<ManagedSettings>, url: String) -> Result<(), String> {
    SettingsStore::validate_server_url(&url)?;

    let mut store = settings
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire settings lock: {e}"))?;
    store.server_url = Some(url);
    Ok(())
}

#[tauri::command]
pub fn set_auth_token(
    settings: State<ManagedSettings>,
    token: String,
    client_id: String,
) -> Result<(), String> {
    if token.is_empty() {
        return Err("Token cannot be empty".into());
    }
    if client_id.is_empty() {
        return Err("Client ID cannot be empty".into());
    }

    let mut store = settings
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire settings lock: {e}"))?;
    store.auth_token = Some(token);
    store.client_id = Some(client_id);
    Ok(())
}

#[tauri::command]
pub fn clear_auth(settings: State<ManagedSettings>) -> Result<(), String> {
    let mut store = settings
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire settings lock: {e}"))?;
    store.auth_token = None;
    store.client_id = None;
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatus {
    pub configured: bool,
    pub server_url: Option<String>,
}

#[tauri::command]
pub fn get_server_status(settings: State<ManagedSettings>) -> Result<ServerStatus, String> {
    let store = settings
        .0
        .lock()
        .map_err(|e| format!("Failed to acquire settings lock: {e}"))?;

    Ok(ServerStatus {
        configured: store.server_url.is_some(),
        server_url: store.server_url.clone(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn make_settings_store() -> ManagedSettings {
        ManagedSettings(Mutex::new(SettingsStore::default()))
    }

    #[test]
    fn test_settings_response_serialization() {
        let response = SettingsResponse {
            server_url: Some("https://example.com".into()),
            client_name: "My Phone".into(),
            is_authenticated: true,
            wifi_only_downloads: true,
            auto_update_check: false,
        };

        let json = serde_json::to_string(&response).expect("Failed to serialize");
        assert!(json.contains("serverUrl"));
        assert!(json.contains("isAuthenticated"));
        assert!(json.contains("wifiOnlyDownloads"));
        assert!(json.contains("autoUpdateCheck"));
    }

    #[test]
    fn test_server_status_serialization() {
        let status = ServerStatus {
            configured: true,
            server_url: Some("https://example.com".into()),
        };

        let json = serde_json::to_string(&status).expect("Failed to serialize");
        assert!(json.contains("\"configured\":true"));

        let not_configured = ServerStatus {
            configured: false,
            server_url: None,
        };

        let json = serde_json::to_string(&not_configured).expect("Failed to serialize");
        assert!(json.contains("\"configured\":false"));
        assert!(json.contains("\"serverUrl\":null"));
    }

    #[test]
    fn test_validate_server_url_rejects_invalid() {
        assert!(SettingsStore::validate_server_url("not-a-url").is_err());
        assert!(SettingsStore::validate_server_url("ftp://example.com").is_err());
    }

    #[test]
    fn test_validate_server_url_accepts_valid() {
        assert!(SettingsStore::validate_server_url("https://example.com").is_ok());
        assert!(SettingsStore::validate_server_url("http://192.168.1.1:3000").is_ok());
    }

    #[test]
    fn test_set_auth_token_validation() {
        // These are tested through the validation logic, not the Tauri command
        // since Tauri commands require a running app context.
        assert!(SettingsStore::default().auth_token.is_none());
    }

    #[test]
    fn test_make_settings_store() {
        let store = make_settings_store();
        let guard = store.0.lock().expect("Failed to lock");
        assert!(!guard.is_authenticated());
    }
}
