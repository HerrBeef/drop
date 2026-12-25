use serde::{Deserialize, Serialize};

/// Category for Android applications.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AppCategory {
    Game,
    Tool,
    Launcher,
    Utility,
    Social,
    Entertainment,
    Productivity,
    Education,
    Finance,
    Health,
    Navigation,
    Shopping,
    Other,
}

impl AppCategory {
    /// Returns the display name for this category.
    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Game => "Games",
            Self::Tool => "Tools",
            Self::Launcher => "Launchers",
            Self::Utility => "Utilities",
            Self::Social => "Social",
            Self::Entertainment => "Entertainment",
            Self::Productivity => "Productivity",
            Self::Education => "Education",
            Self::Finance => "Finance",
            Self::Health => "Health & Fitness",
            Self::Navigation => "Navigation",
            Self::Shopping => "Shopping",
            Self::Other => "Other",
        }
    }

    /// Returns all categories.
    pub fn all() -> &'static [AppCategory] {
        &[
            Self::Game,
            Self::Tool,
            Self::Launcher,
            Self::Utility,
            Self::Social,
            Self::Entertainment,
            Self::Productivity,
            Self::Education,
            Self::Finance,
            Self::Health,
            Self::Navigation,
            Self::Shopping,
            Self::Other,
        ]
    }

    /// Returns true if this category represents a game.
    #[allow(dead_code)]
    pub fn is_game(&self) -> bool {
        matches!(self, Self::Game)
    }

    /// Returns true if this category represents a general application.
    #[allow(dead_code)]
    pub fn is_app(&self) -> bool {
        !self.is_game()
    }

    /// Parses a category from a string (case-insensitive).
    #[allow(dead_code)]
    pub fn from_str(s: &str) -> Option<Self> {
        let lower = s.to_lowercase();
        Self::all()
            .iter()
            .find(|c| {
                c.display_name().to_lowercase() == lower || format!("{c:?}").to_lowercase() == lower
            })
            .copied()
    }
}

/// Content type distinguishing games from general applications.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ContentType {
    Game,
    Application,
    Emulator,
    Dependency,
}

impl ContentType {
    /// Returns true if this content type should be shown in the games section.
    pub fn is_game_section(&self) -> bool {
        matches!(self, Self::Game | Self::Emulator)
    }

    /// Returns true if this content type should be shown in the apps section.
    pub fn is_app_section(&self) -> bool {
        matches!(self, Self::Application)
    }

    /// Returns true if playtime tracking is enabled by default.
    #[allow(dead_code)]
    pub fn tracks_playtime_by_default(&self) -> bool {
        matches!(self, Self::Game | Self::Emulator)
    }

    /// Returns true if cloud saves are enabled by default.
    #[allow(dead_code)]
    pub fn has_cloud_saves_by_default(&self) -> bool {
        matches!(self, Self::Game | Self::Emulator)
    }

    /// Parses from the server's GameType enum string.
    #[allow(dead_code)]
    pub fn from_game_type(s: &str) -> Self {
        match s {
            "Game" => Self::Game,
            "Emulator" => Self::Emulator,
            "Dependency" => Self::Dependency,
            "Application" => Self::Application,
            _ => Self::Game,
        }
    }
}

/// Extended metadata for an app/library entry.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppMetadata {
    pub content_type: Option<ContentType>,
    pub category: Option<AppCategory>,
    pub android_permissions: Vec<String>,
    pub developer_name: Option<String>,
    pub website: Option<String>,
    pub source_code_url: Option<String>,
    pub license: Option<String>,
    pub contains_ads: bool,
    pub contains_in_app_purchases: bool,
}

impl AppMetadata {
    /// Returns true if this entry should be shown in the games section.
    #[allow(dead_code)]
    pub fn is_game(&self) -> bool {
        self.content_type
            .map(|t| t.is_game_section())
            .unwrap_or(true) // Default to game for backward compatibility
    }

    /// Returns true if this entry should be shown in the apps section.
    #[allow(dead_code)]
    pub fn is_app(&self) -> bool {
        self.content_type
            .map(|t| t.is_app_section())
            .unwrap_or(false)
    }

    /// Returns the display category for this app.
    #[allow(dead_code)]
    pub fn display_category(&self) -> &'static str {
        self.category.map(|c| c.display_name()).unwrap_or("Other")
    }

    /// Groups permissions by their protection level.
    pub fn grouped_permissions(&self) -> PermissionGroups {
        let mut groups = PermissionGroups::default();

        for perm in &self.android_permissions {
            if perm.contains("NORMAL") || is_normal_permission(perm) {
                groups.normal.push(perm.clone());
            } else if perm.contains("dangerous") || is_dangerous_permission(perm) {
                groups.dangerous.push(perm.clone());
            } else if perm.contains("signature") || is_signature_permission(perm) {
                groups.signature.push(perm.clone());
            } else {
                groups.other.push(perm.clone());
            }
        }

        groups
    }
}

/// Permissions grouped by protection level.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionGroups {
    pub normal: Vec<String>,
    pub dangerous: Vec<String>,
    pub signature: Vec<String>,
    pub other: Vec<String>,
}

/// Returns true if the permission is a normal (auto-granted) permission.
fn is_normal_permission(perm: &str) -> bool {
    const NORMAL: &[&str] = &[
        "android.permission.INTERNET",
        "android.permission.ACCESS_NETWORK_STATE",
        "android.permission.ACCESS_WIFI_STATE",
        "android.permission.BLUETOOTH",
        "android.permission.BLUETOOTH_ADMIN",
        "android.permission.VIBRATE",
        "android.permission.WAKE_LOCK",
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.REQUEST_INSTALL_PACKAGES",
    ];
    NORMAL.contains(&perm)
}

/// Returns true if the permission is a dangerous (runtime) permission.
fn is_dangerous_permission(perm: &str) -> bool {
    const DANGEROUS_PREFIXES: &[&str] = &[
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
        "android.permission.READ_CONTACTS",
        "android.permission.WRITE_CONTACTS",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.READ_MEDIA_",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.READ_PHONE_STATE",
        "android.permission.CALL_PHONE",
        "android.permission.SEND_SMS",
        "android.permission.READ_SMS",
        "android.permission.BODY_SENSORS",
        "android.permission.ACTIVITY_RECOGNITION",
    ];
    DANGEROUS_PREFIXES.iter().any(|p| perm.starts_with(p))
}

/// Returns true if the permission is a signature-level permission.
fn is_signature_permission(perm: &str) -> bool {
    const SIGNATURE_PREFIXES: &[&str] = &[
        "android.permission.BIND_",
        "android.permission.MANAGE_",
        "android.permission.WRITE_SECURE_SETTINGS",
        "android.permission.PACKAGE_USAGE_STATS",
        "android.permission.SYSTEM_ALERT_WINDOW",
    ];
    SIGNATURE_PREFIXES.iter().any(|p| perm.starts_with(p))
}

/// Filters library entries by content type.
#[allow(dead_code)]
pub fn filter_by_content_type<'a, T>(
    entries: impl Iterator<Item = &'a T>,
    get_content_type: impl Fn(&T) -> Option<ContentType>,
    content_type: ContentType,
) -> Vec<&'a T> {
    entries
        .filter(|e| {
            get_content_type(e)
                .map(|t| match content_type {
                    ContentType::Game => t.is_game_section(),
                    ContentType::Application => t.is_app_section(),
                    other => t == other,
                })
                .unwrap_or(content_type == ContentType::Game) // Default to game
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_app_category_display_name() {
        assert_eq!(AppCategory::Game.display_name(), "Games");
        assert_eq!(AppCategory::Tool.display_name(), "Tools");
        assert_eq!(AppCategory::Productivity.display_name(), "Productivity");
        assert_eq!(AppCategory::Health.display_name(), "Health & Fitness");
    }

    #[test]
    fn test_app_category_is_game() {
        assert!(AppCategory::Game.is_game());
        assert!(!AppCategory::Game.is_app());
        assert!(!AppCategory::Tool.is_game());
        assert!(AppCategory::Tool.is_app());
    }

    #[test]
    fn test_app_category_from_str() {
        assert_eq!(AppCategory::from_str("games"), Some(AppCategory::Game));
        assert_eq!(AppCategory::from_str("Tools"), Some(AppCategory::Tool));
        assert_eq!(
            AppCategory::from_str("PRODUCTIVITY"),
            Some(AppCategory::Productivity)
        );
        assert_eq!(AppCategory::from_str("nonexistent"), None);
    }

    #[test]
    fn test_app_category_all() {
        let all = AppCategory::all();
        assert!(all.len() >= 10);
        assert!(all.contains(&AppCategory::Game));
        assert!(all.contains(&AppCategory::Tool));
    }

    #[test]
    fn test_content_type_is_game_section() {
        assert!(ContentType::Game.is_game_section());
        assert!(ContentType::Emulator.is_game_section());
        assert!(!ContentType::Application.is_game_section());
        assert!(!ContentType::Dependency.is_game_section());
    }

    #[test]
    fn test_content_type_is_app_section() {
        assert!(ContentType::Application.is_app_section());
        assert!(!ContentType::Game.is_app_section());
        assert!(!ContentType::Emulator.is_app_section());
    }

    #[test]
    fn test_content_type_tracks_playtime() {
        assert!(ContentType::Game.tracks_playtime_by_default());
        assert!(ContentType::Emulator.tracks_playtime_by_default());
        assert!(!ContentType::Application.tracks_playtime_by_default());
        assert!(!ContentType::Dependency.tracks_playtime_by_default());
    }

    #[test]
    fn test_content_type_has_cloud_saves() {
        assert!(ContentType::Game.has_cloud_saves_by_default());
        assert!(!ContentType::Application.has_cloud_saves_by_default());
    }

    #[test]
    fn test_content_type_from_game_type() {
        assert_eq!(ContentType::from_game_type("Game"), ContentType::Game);
        assert_eq!(
            ContentType::from_game_type("Application"),
            ContentType::Application
        );
        assert_eq!(
            ContentType::from_game_type("Emulator"),
            ContentType::Emulator
        );
        assert_eq!(
            ContentType::from_game_type("Dependency"),
            ContentType::Dependency
        );
        assert_eq!(ContentType::from_game_type("Unknown"), ContentType::Game);
    }

    #[test]
    fn test_app_metadata_default() {
        let meta = AppMetadata::default();
        assert!(meta.is_game()); // Default to game for backward compat
        assert!(!meta.is_app());
        assert_eq!(meta.display_category(), "Other");
    }

    #[test]
    fn test_app_metadata_is_game() {
        let game_meta = AppMetadata {
            content_type: Some(ContentType::Game),
            ..Default::default()
        };
        assert!(game_meta.is_game());
        assert!(!game_meta.is_app());

        let app_meta = AppMetadata {
            content_type: Some(ContentType::Application),
            ..Default::default()
        };
        assert!(!app_meta.is_game());
        assert!(app_meta.is_app());
    }

    #[test]
    fn test_app_metadata_display_category() {
        let meta = AppMetadata {
            category: Some(AppCategory::Productivity),
            ..Default::default()
        };
        assert_eq!(meta.display_category(), "Productivity");
    }

    #[test]
    fn test_grouped_permissions() {
        let meta = AppMetadata {
            android_permissions: vec![
                "android.permission.INTERNET".into(),
                "android.permission.CAMERA".into(),
                "android.permission.ACCESS_FINE_LOCATION".into(),
                "android.permission.BIND_ACCESSIBILITY_SERVICE".into(),
                "com.example.CUSTOM_PERMISSION".into(),
            ],
            ..Default::default()
        };

        let groups = meta.grouped_permissions();
        assert!(
            groups
                .normal
                .contains(&"android.permission.INTERNET".into())
        );
        assert!(
            groups
                .dangerous
                .contains(&"android.permission.CAMERA".into())
        );
        assert!(
            groups
                .dangerous
                .contains(&"android.permission.ACCESS_FINE_LOCATION".into())
        );
        assert!(
            groups
                .signature
                .contains(&"android.permission.BIND_ACCESSIBILITY_SERVICE".into())
        );
        assert!(
            groups
                .other
                .contains(&"com.example.CUSTOM_PERMISSION".into())
        );
    }

    #[test]
    fn test_is_normal_permission() {
        assert!(is_normal_permission("android.permission.INTERNET"));
        assert!(is_normal_permission("android.permission.VIBRATE"));
        assert!(!is_normal_permission("android.permission.CAMERA"));
    }

    #[test]
    fn test_is_dangerous_permission() {
        assert!(is_dangerous_permission("android.permission.CAMERA"));
        assert!(is_dangerous_permission(
            "android.permission.ACCESS_FINE_LOCATION"
        ));
        assert!(is_dangerous_permission(
            "android.permission.READ_MEDIA_IMAGES"
        ));
        assert!(!is_dangerous_permission("android.permission.INTERNET"));
    }

    #[test]
    fn test_is_signature_permission() {
        assert!(is_signature_permission(
            "android.permission.BIND_ACCESSIBILITY_SERVICE"
        ));
        assert!(is_signature_permission(
            "android.permission.MANAGE_EXTERNAL_STORAGE"
        ));
        assert!(!is_signature_permission("android.permission.INTERNET"));
    }

    #[test]
    fn test_app_category_serialization() {
        assert_eq!(
            serde_json::to_string(&AppCategory::Game).unwrap(),
            "\"game\""
        );
        assert_eq!(
            serde_json::to_string(&AppCategory::Productivity).unwrap(),
            "\"productivity\""
        );
    }

    #[test]
    fn test_content_type_serialization() {
        assert_eq!(
            serde_json::to_string(&ContentType::Game).unwrap(),
            "\"game\""
        );
        assert_eq!(
            serde_json::to_string(&ContentType::Application).unwrap(),
            "\"application\""
        );
    }

    #[test]
    fn test_app_metadata_serialization() {
        let meta = AppMetadata {
            content_type: Some(ContentType::Application),
            category: Some(AppCategory::Tool),
            android_permissions: vec!["android.permission.INTERNET".into()],
            developer_name: Some("Test Dev".into()),
            contains_ads: true,
            contains_in_app_purchases: false,
            ..Default::default()
        };

        let json = serde_json::to_string(&meta).expect("Failed to serialize");
        assert!(json.contains("contentType"));
        assert!(json.contains("category"));
        assert!(json.contains("androidPermissions"));
        assert!(json.contains("containsAds"));

        let deserialized: AppMetadata = serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.content_type, Some(ContentType::Application));
        assert_eq!(deserialized.category, Some(AppCategory::Tool));
    }

    #[test]
    fn test_permission_groups_serialization() {
        let groups = PermissionGroups {
            normal: vec!["android.permission.INTERNET".into()],
            dangerous: vec!["android.permission.CAMERA".into()],
            signature: vec![],
            other: vec![],
        };

        let json = serde_json::to_string(&groups).expect("Failed to serialize");
        assert!(json.contains("normal"));
        assert!(json.contains("dangerous"));
    }
}
