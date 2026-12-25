use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::AppHandle;

/// Persistent settings for the Android client.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsStore {
    pub server_url: Option<String>,
    pub auth_token: Option<String>,
    pub client_id: Option<String>,
    pub client_name: String,
    pub wifi_only_downloads: bool,
    pub auto_update_check: bool,
}

impl Default for SettingsStore {
    fn default() -> Self {
        Self {
            server_url: None,
            auth_token: None,
            client_id: None,
            client_name: "Android Device".into(),
            wifi_only_downloads: true,
            auto_update_check: true,
        }
    }
}

impl SettingsStore {
    /// Loads settings from persistent storage.
    ///
    /// On Android, this would use SharedPreferences via JNI.
    /// For now, returns defaults (persistence will be added in a later phase).
    pub fn load(_app: &AppHandle) -> Result<Self, String> {
        Ok(Self::default())
    }

    /// Validates that the server URL is well-formed.
    pub fn validate_server_url(url: &str) -> Result<(), String> {
        let parsed = url::Url::parse(url).map_err(|e| format!("Invalid URL: {e}"))?;
        match parsed.scheme() {
            "http" | "https" => Ok(()),
            s => Err(format!("Unsupported scheme: {s}. Use http or https.")),
        }
    }

    /// Returns true if the store has valid authentication credentials.
    pub fn is_authenticated(&self) -> bool {
        self.server_url.is_some() && self.auth_token.is_some() && self.client_id.is_some()
    }
}

/// Thread-safe wrapper for settings managed by Tauri.
pub struct ManagedSettings(pub Mutex<SettingsStore>);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_settings() {
        let settings = SettingsStore::default();
        assert!(settings.server_url.is_none());
        assert!(settings.auth_token.is_none());
        assert!(settings.client_id.is_none());
        assert_eq!(settings.client_name, "Android Device");
        assert!(settings.wifi_only_downloads);
        assert!(settings.auto_update_check);
    }

    #[test]
    fn test_is_authenticated() {
        let mut settings = SettingsStore::default();
        assert!(!settings.is_authenticated());

        settings.server_url = Some("https://example.com".into());
        assert!(!settings.is_authenticated());

        settings.auth_token = Some("token".into());
        assert!(!settings.is_authenticated());

        settings.client_id = Some("client-1".into());
        assert!(settings.is_authenticated());
    }

    #[test]
    fn test_validate_server_url_valid() {
        assert!(SettingsStore::validate_server_url("https://example.com").is_ok());
        assert!(SettingsStore::validate_server_url("http://localhost:3000").is_ok());
        assert!(
            SettingsStore::validate_server_url("https://headwater.example.com:8443/api").is_ok()
        );
    }

    #[test]
    fn test_validate_server_url_invalid() {
        assert!(SettingsStore::validate_server_url("not-a-url").is_err());
        assert!(SettingsStore::validate_server_url("ftp://example.com").is_err());
        assert!(SettingsStore::validate_server_url("").is_err());
        assert!(SettingsStore::validate_server_url("file:///etc/passwd").is_err());
    }

    #[test]
    fn test_settings_serialization() {
        let settings = SettingsStore {
            server_url: Some("https://example.com".into()),
            auth_token: Some("secret".into()),
            client_id: Some("client-1".into()),
            client_name: "My Phone".into(),
            wifi_only_downloads: false,
            auto_update_check: true,
        };

        let json = serde_json::to_string(&settings).expect("Failed to serialize");
        assert!(json.contains("serverUrl"));
        assert!(json.contains("authToken"));
        assert!(json.contains("clientId"));
        assert!(json.contains("wifiOnlyDownloads"));

        let deserialized: SettingsStore =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.server_url, Some("https://example.com".into()));
        assert_eq!(deserialized.client_name, "My Phone");
        assert!(!deserialized.wifi_only_downloads);
    }
}
