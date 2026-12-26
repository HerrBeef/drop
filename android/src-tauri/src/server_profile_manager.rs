use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

/// Maximum number of server profiles allowed.
const MAX_SERVER_PROFILES: usize = 20;

/// Returns the current Unix timestamp in milliseconds.
fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Represents a configured Headwater server profile.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    /// Unique alias for this server (e.g., "main", "home", "work")
    pub alias: String,
    /// Display name for the server
    pub name: String,
    /// Server URL
    pub url: String,
    /// Authentication token (optional)
    pub auth_token: Option<String>,
    /// Client ID (optional)
    pub client_id: Option<String>,
    /// Whether this is the currently active server
    pub is_active: bool,
    /// Unix timestamp when created
    pub created_at: i64,
    /// Unix timestamp when last updated
    pub updated_at: i64,
}

impl ServerProfile {
    pub fn new(alias: &str, name: &str, url: &str) -> Self {
        let now = now_millis();
        Self {
            alias: alias.to_string(),
            name: name.to_string(),
            url: url.to_string(),
            auth_token: None,
            client_id: None,
            is_active: false,
            created_at: now,
            updated_at: now,
        }
    }

    /// Returns true if this profile has valid authentication credentials.
    #[allow(dead_code)]
    pub fn is_authenticated(&self) -> bool {
        self.auth_token.is_some() && self.client_id.is_some()
    }

    /// Validates the profile data.
    pub fn validate(&self) -> Result<(), String> {
        if self.alias.is_empty() {
            return Err("Alias cannot be empty".into());
        }
        if !self
            .alias
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err(
                "Alias must contain only alphanumeric characters, hyphens, and underscores".into(),
            );
        }
        if self.name.is_empty() {
            return Err("Name cannot be empty".into());
        }
        // Validate URL
        let parsed = url::Url::parse(&self.url).map_err(|e| format!("Invalid URL: {e}"))?;
        match parsed.scheme() {
            "http" | "https" => {}
            s => return Err(format!("Unsupported scheme: {s}. Use http or https.")),
        }
        Ok(())
    }
}

/// Manages multiple server profiles.
#[derive(Debug, Default)]
pub struct ServerProfileManager {
    profiles: HashMap<String, ServerProfile>,
    active_alias: Option<String>,
}

impl ServerProfileManager {
    pub fn new() -> Self {
        Self {
            profiles: HashMap::new(),
            active_alias: None,
        }
    }

    /// Add a new server profile. Returns the created profile.
    pub fn add(&mut self, profile: ServerProfile) -> Result<ServerProfile, String> {
        profile.validate()?;

        if self.profiles.contains_key(&profile.alias) {
            return Err(format!(
                "Profile with alias '{}' already exists",
                profile.alias
            ));
        }

        if self.profiles.len() >= MAX_SERVER_PROFILES {
            return Err(format!(
                "Maximum {} server profiles allowed",
                MAX_SERVER_PROFILES
            ));
        }

        let alias = profile.alias.clone();
        self.profiles.insert(alias.clone(), profile.clone());

        // If this is the first profile, make it active
        if self.active_alias.is_none() {
            self.set_active(&alias)?;
        }

        Ok(profile)
    }

    /// Get a profile by alias.
    pub fn get(&self, alias: &str) -> Option<&ServerProfile> {
        self.profiles.get(alias)
    }

    /// List all profiles.
    pub fn list(&self) -> Vec<ServerProfile> {
        let mut profiles: Vec<ServerProfile> = self.profiles.values().cloned().collect();
        profiles.sort_by(|a, b| a.name.cmp(&b.name));
        profiles
    }

    /// Get the active profile.
    pub fn get_active(&self) -> Option<&ServerProfile> {
        self.active_alias
            .as_ref()
            .and_then(|alias| self.profiles.get(alias))
    }

    /// Get the active profile's alias.
    pub fn get_active_alias(&self) -> Option<&str> {
        self.active_alias.as_deref()
    }

    /// Set the active profile by alias.
    pub fn set_active(&mut self, alias: &str) -> Result<(), String> {
        if !self.profiles.contains_key(alias) {
            return Err(format!("Profile not found: {alias}"));
        }

        // Deactivate all profiles
        for profile in self.profiles.values_mut() {
            profile.is_active = false;
        }

        // Activate the selected profile
        if let Some(profile) = self.profiles.get_mut(alias) {
            profile.is_active = true;
            profile.updated_at = now_millis();
        }

        self.active_alias = Some(alias.to_string());
        Ok(())
    }

    /// Update an existing profile.
    pub fn update(
        &mut self,
        alias: &str,
        name: Option<String>,
        url: Option<String>,
        auth_token: Option<Option<String>>,
        client_id: Option<Option<String>>,
    ) -> Result<ServerProfile, String> {
        let profile = self
            .profiles
            .get_mut(alias)
            .ok_or_else(|| format!("Profile not found: {alias}"))?;

        if let Some(n) = name {
            if n.is_empty() {
                return Err("Name cannot be empty".into());
            }
            profile.name = n;
        }
        if let Some(u) = url {
            let parsed = url::Url::parse(&u).map_err(|e| format!("Invalid URL: {e}"))?;
            match parsed.scheme() {
                "http" | "https" => {}
                s => return Err(format!("Unsupported scheme: {s}")),
            }
            profile.url = u;
        }
        if let Some(t) = auth_token {
            profile.auth_token = t;
        }
        if let Some(c) = client_id {
            profile.client_id = c;
        }

        profile.updated_at = now_millis();
        profile.validate()?;
        Ok(profile.clone())
    }

    /// Remove a profile by alias.
    pub fn remove(&mut self, alias: &str) -> Result<ServerProfile, String> {
        let profile = self
            .profiles
            .remove(alias)
            .ok_or_else(|| format!("Profile not found: {alias}"))?;

        // If the removed profile was active, activate another one
        if self.active_alias.as_deref() == Some(alias) {
            self.active_alias = None;
            if let Some(first_alias) = self.profiles.keys().next().cloned() {
                let _ = self.set_active(&first_alias);
            }
        }

        Ok(profile)
    }

    /// Count of profiles.
    pub fn count(&self) -> usize {
        self.profiles.len()
    }

    /// Check if a profile exists.
    pub fn exists(&self, alias: &str) -> bool {
        self.profiles.contains_key(alias)
    }

    /// Export all profiles to a JSON-serializable vector.
    /// Auth tokens are excluded for security.
    pub fn export(&self) -> Vec<ServerProfileExport> {
        self.profiles
            .values()
            .map(|p| ServerProfileExport {
                alias: p.alias.clone(),
                name: p.name.clone(),
                url: p.url.clone(),
                is_active: p.is_active,
            })
            .collect()
    }

    /// Import profiles from exported data.
    /// Returns the number of profiles imported.
    pub fn import(&mut self, profiles: Vec<ServerProfileExport>) -> Result<usize, String> {
        let mut imported = 0;
        for p in profiles {
            if self.profiles.contains_key(&p.alias) {
                continue; // Skip existing
            }
            let profile = ServerProfile::new(&p.alias, &p.name, &p.url);
            if self.add(profile).is_ok() {
                imported += 1;
            }
        }
        Ok(imported)
    }

    /// Clear all profiles.
    pub fn clear_all(&mut self) -> usize {
        let count = self.profiles.len();
        self.profiles.clear();
        self.active_alias = None;
        count
    }
}

/// Export format for server profiles (excludes sensitive data).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfileExport {
    pub alias: String,
    pub name: String,
    pub url: String,
    pub is_active: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_profile(alias: &str, name: &str, url: &str) -> ServerProfile {
        ServerProfile::new(alias, name, url)
    }

    #[test]
    fn test_profile_new() {
        let p = make_profile("main", "Main Server", "https://example.com");
        assert_eq!(p.alias, "main");
        assert_eq!(p.name, "Main Server");
        assert_eq!(p.url, "https://example.com");
        assert!(!p.is_active);
        assert!(!p.is_authenticated());
    }

    #[test]
    fn test_profile_validate_valid() {
        let p = make_profile("main", "Main", "https://example.com");
        assert!(p.validate().is_ok());
    }

    #[test]
    fn test_profile_validate_empty_alias() {
        let p = make_profile("", "Main", "https://example.com");
        assert!(p.validate().is_err());
    }

    #[test]
    fn test_profile_validate_invalid_alias_chars() {
        let p = make_profile("main server!", "Main", "https://example.com");
        assert!(p.validate().is_err());
    }

    #[test]
    fn test_profile_validate_empty_name() {
        let p = make_profile("main", "", "https://example.com");
        assert!(p.validate().is_err());
    }

    #[test]
    fn test_profile_validate_invalid_url() {
        let p = make_profile("main", "Main", "not-a-url");
        assert!(p.validate().is_err());
    }

    #[test]
    fn test_profile_validate_ftp_scheme() {
        let p = make_profile("main", "Main", "ftp://example.com");
        assert!(p.validate().is_err());
    }

    #[test]
    fn test_profile_is_authenticated() {
        let mut p = make_profile("main", "Main", "https://example.com");
        assert!(!p.is_authenticated());

        p.auth_token = Some("token".into());
        assert!(!p.is_authenticated());

        p.client_id = Some("client-1".into());
        assert!(p.is_authenticated());
    }

    #[test]
    fn test_manager_add_and_get() {
        let mut m = ServerProfileManager::new();
        let p = m
            .add(make_profile("main", "Main", "https://example.com"))
            .expect("add failed");
        assert_eq!(p.alias, "main");
        assert_eq!(m.count(), 1);
        assert!(m.exists("main"));
        assert!(m.get("main").is_some());
    }

    #[test]
    fn test_manager_add_duplicate() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://example.com"))
            .expect("add failed");
        let result = m.add(make_profile("main", "Duplicate", "https://other.com"));
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_first_profile_becomes_active() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://example.com"))
            .expect("add failed");
        assert_eq!(m.get_active_alias(), Some("main"));
        assert!(m.get_active().expect("active").is_active);
    }

    #[test]
    fn test_manager_set_active() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");
        m.add(make_profile("home", "Home", "https://b.com"))
            .expect("add failed");

        assert_eq!(m.get_active_alias(), Some("main"));

        m.set_active("home").expect("set_active failed");
        assert_eq!(m.get_active_alias(), Some("home"));
        assert!(m.get("home").expect("get").is_active);
        assert!(!m.get("main").expect("get").is_active);
    }

    #[test]
    fn test_manager_set_active_nonexistent() {
        let mut m = ServerProfileManager::new();
        let result = m.set_active("nonexistent");
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_update() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");

        let updated = m
            .update(
                "main",
                Some("Updated Name".into()),
                Some("https://new.com".into()),
                Some(Some("token".into())),
                Some(Some("client-1".into())),
            )
            .expect("update failed");

        assert_eq!(updated.name, "Updated Name");
        assert_eq!(updated.url, "https://new.com");
        assert!(updated.is_authenticated());
    }

    #[test]
    fn test_manager_update_nonexistent() {
        let mut m = ServerProfileManager::new();
        let result = m.update("nonexistent", Some("Name".into()), None, None, None);
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_remove() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");
        m.add(make_profile("home", "Home", "https://b.com"))
            .expect("add failed");

        assert_eq!(m.count(), 2);
        let removed = m.remove("main").expect("remove failed");
        assert_eq!(removed.alias, "main");
        assert_eq!(m.count(), 1);
        assert!(!m.exists("main"));
    }

    #[test]
    fn test_manager_remove_active_switches() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");
        m.add(make_profile("home", "Home", "https://b.com"))
            .expect("add failed");

        assert_eq!(m.get_active_alias(), Some("main"));
        m.remove("main").expect("remove failed");
        // Should have switched to the remaining profile
        assert_eq!(m.get_active_alias(), Some("home"));
    }

    #[test]
    fn test_manager_remove_nonexistent() {
        let mut m = ServerProfileManager::new();
        let result = m.remove("nonexistent");
        assert!(result.is_err());
    }

    #[test]
    fn test_manager_list() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("b", "B Server", "https://b.com"))
            .expect("add failed");
        m.add(make_profile("a", "A Server", "https://a.com"))
            .expect("add failed");

        let list = m.list();
        assert_eq!(list.len(), 2);
        // Sorted by name
        assert_eq!(list[0].name, "A Server");
        assert_eq!(list[1].name, "B Server");
    }

    #[test]
    fn test_manager_export() {
        let mut m = ServerProfileManager::new();
        let mut p = make_profile("main", "Main", "https://a.com");
        p.auth_token = Some("secret".into());
        m.add(p).expect("add failed");

        let exported = m.export();
        assert_eq!(exported.len(), 1);
        assert_eq!(exported[0].alias, "main");
        // Auth token should NOT be in export
        let json = serde_json::to_string(&exported).expect("serialize");
        assert!(!json.contains("secret"));
        assert!(!json.contains("authToken"));
    }

    #[test]
    fn test_manager_import() {
        let mut m = ServerProfileManager::new();
        let export = vec![
            ServerProfileExport {
                alias: "main".into(),
                name: "Main".into(),
                url: "https://a.com".into(),
                is_active: true,
            },
            ServerProfileExport {
                alias: "home".into(),
                name: "Home".into(),
                url: "https://b.com".into(),
                is_active: false,
            },
        ];

        let imported = m.import(export).expect("import failed");
        assert_eq!(imported, 2);
        assert_eq!(m.count(), 2);
    }

    #[test]
    fn test_manager_import_skips_existing() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");

        let export = vec![ServerProfileExport {
            alias: "main".into(),
            name: "Main".into(),
            url: "https://a.com".into(),
            is_active: true,
        }];

        let imported = m.import(export).expect("import failed");
        assert_eq!(imported, 0); // Skipped existing
        assert_eq!(m.count(), 1);
    }

    #[test]
    fn test_manager_clear_all() {
        let mut m = ServerProfileManager::new();
        m.add(make_profile("main", "Main", "https://a.com"))
            .expect("add failed");
        m.add(make_profile("home", "Home", "https://b.com"))
            .expect("add failed");

        let cleared = m.clear_all();
        assert_eq!(cleared, 2);
        assert_eq!(m.count(), 0);
        assert!(m.get_active_alias().is_none());
    }

    #[test]
    fn test_manager_max_profiles() {
        let mut m = ServerProfileManager::new();
        for i in 0..MAX_SERVER_PROFILES {
            m.add(make_profile(
                &format!("server-{i}"),
                &format!("Server {i}"),
                "https://example.com",
            ))
            .expect("add failed");
        }
        assert_eq!(m.count(), MAX_SERVER_PROFILES);

        let result = m.add(make_profile("overflow", "Overflow", "https://example.com"));
        assert!(result.is_err());
    }

    #[test]
    fn test_profile_serialization() {
        let p = make_profile("main", "Main Server", "https://example.com");
        let json = serde_json::to_string(&p).expect("serialize");
        assert!(json.contains("\"alias\":\"main\""));
        assert!(json.contains("cameraCase") || json.contains("isActive"));
        assert!(json.contains("createdAt"));

        let deserialized: ServerProfile = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.alias, "main");
        assert_eq!(deserialized.name, "Main Server");
    }

    #[test]
    fn test_export_serialization() {
        let export = ServerProfileExport {
            alias: "main".into(),
            name: "Main".into(),
            url: "https://example.com".into(),
            is_active: true,
        };
        let json = serde_json::to_string(&export).expect("serialize");
        assert!(json.contains("\"isActive\":true"));

        let deserialized: ServerProfileExport = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.alias, "main");
        assert!(deserialized.is_active);
    }
}
