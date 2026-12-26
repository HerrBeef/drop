use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

/// Returns the current Unix timestamp in milliseconds.
pub(crate) fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Type of home screen widget.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WidgetType {
    /// Shows the last played game with a launch button
    ContinuePlaying,
    /// Shows download progress and status
    DownloadStatus,
}

impl WidgetType {
    /// Returns the widget provider class name suffix.
    pub fn provider_name(&self) -> &'static str {
        match self {
            Self::ContinuePlaying => "ContinuePlayingWidgetProvider",
            Self::DownloadStatus => "DownloadStatusWidgetProvider",
        }
    }

    /// Returns the widget layout resource name.
    pub fn layout_name(&self) -> &'static str {
        match self {
            Self::ContinuePlaying => "widget_continue_playing",
            Self::DownloadStatus => "widget_download_status",
        }
    }

    /// All available widget types.
    pub fn all() -> &'static [WidgetType] {
        &[Self::ContinuePlaying, Self::DownloadStatus]
    }
}

/// Data for the "Continue Playing" widget.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinuePlayingData {
    /// Game ID to launch
    pub game_id: Option<String>,
    /// Game display name
    pub game_name: Option<String>,
    /// Package name for launch intent
    pub package_name: Option<String>,
    /// Path to game icon (optional)
    pub icon_path: Option<String>,
    /// Unix timestamp of last play session
    pub last_played_at: Option<i64>,
    /// Total playtime in seconds
    pub total_playtime_seconds: u64,
    /// Whether a game is available to continue
    pub has_game: bool,
}

impl ContinuePlayingData {
    /// Create an empty state (no game to continue).
    pub fn empty() -> Self {
        Self::default()
    }

    /// Create data for a specific game.
    pub fn for_game(
        game_id: &str,
        game_name: &str,
        package_name: &str,
        last_played_at: i64,
        total_playtime_seconds: u64,
    ) -> Self {
        Self {
            game_id: Some(game_id.to_string()),
            game_name: Some(game_name.to_string()),
            package_name: Some(package_name.to_string()),
            icon_path: None,
            last_played_at: Some(last_played_at),
            total_playtime_seconds,
            has_game: true,
        }
    }

    /// Format the last played time as a human-readable string.
    #[allow(dead_code)]
    pub fn last_played_label(&self) -> String {
        match self.last_played_at {
            Some(ts) => {
                let now = now_millis();
                let diff_seconds = (now - ts) / 1000;
                if diff_seconds < 60 {
                    "Just now".to_string()
                } else if diff_seconds < 3600 {
                    format!("{}m ago", diff_seconds / 60)
                } else if diff_seconds < 86400 {
                    format!("{}h ago", diff_seconds / 3600)
                } else {
                    format!("{}d ago", diff_seconds / 86400)
                }
            }
            None => "Never played".to_string(),
        }
    }

    /// Format total playtime as a human-readable string.
    #[allow(dead_code)]
    pub fn playtime_label(&self) -> String {
        let hours = self.total_playtime_seconds / 3600;
        let minutes = (self.total_playtime_seconds % 3600) / 60;
        if hours > 0 {
            format!("{hours}h {minutes}m played")
        } else if minutes > 0 {
            format!("{minutes}m played")
        } else {
            "Not played yet".to_string()
        }
    }
}

/// Data for the "Download Status" widget.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadStatusData {
    /// Number of active downloads
    pub active_count: usize,
    /// Number of paused downloads
    pub paused_count: usize,
    /// Number of queued downloads
    pub queued_count: usize,
    /// Total bytes across all downloads
    pub total_bytes: u64,
    /// Downloaded bytes across all downloads
    pub downloaded_bytes: u64,
    /// Name of the currently downloading game (if any)
    pub current_game_name: Option<String>,
    /// Whether downloads are globally paused
    pub is_paused: bool,
}

impl DownloadStatusData {
    /// Create an empty state (no downloads).
    pub fn empty() -> Self {
        Self::default()
    }

    /// Returns the overall progress percentage (0.0 - 100.0).
    #[allow(dead_code)]
    pub fn progress_percent(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64) * 100.0
    }

    /// Returns true if there are any active or queued downloads.
    #[allow(dead_code)]
    pub fn has_active(&self) -> bool {
        self.active_count > 0 || self.queued_count > 0
    }

    /// Returns a summary label for the widget.
    #[allow(dead_code)]
    pub fn summary_label(&self) -> String {
        if self.is_paused {
            "Paused".to_string()
        } else if self.has_active() {
            let count = self.active_count + self.queued_count;
            format!("{count} downloading")
        } else if self.paused_count > 0 {
            format!("{} paused", self.paused_count)
        } else {
            "No downloads".to_string()
        }
    }

    /// Returns a progress label for the widget.
    #[allow(dead_code)]
    pub fn progress_label(&self) -> String {
        if self.total_bytes > 0 {
            format!("{:.0}%", self.progress_percent())
        } else {
            String::new()
        }
    }
}

/// Manages home screen widget data.
#[derive(Debug, Default)]
pub struct WidgetManager {
    continue_playing: ContinuePlayingData,
    download_status: DownloadStatusData,
    last_updated: HashMap<WidgetType, i64>,
}

impl WidgetManager {
    pub fn new() -> Self {
        Self {
            continue_playing: ContinuePlayingData::empty(),
            download_status: DownloadStatusData::empty(),
            last_updated: HashMap::new(),
        }
    }

    /// Get the continue playing widget data.
    pub fn get_continue_playing(&self) -> &ContinuePlayingData {
        &self.continue_playing
    }

    /// Update the continue playing widget data.
    pub fn update_continue_playing(&mut self, data: ContinuePlayingData) {
        self.continue_playing = data;
        self.last_updated
            .insert(WidgetType::ContinuePlaying, now_millis());
    }

    /// Clear the continue playing widget (no game to continue).
    pub fn clear_continue_playing(&mut self) {
        self.continue_playing = ContinuePlayingData::empty();
        self.last_updated
            .insert(WidgetType::ContinuePlaying, now_millis());
    }

    /// Get the download status widget data.
    pub fn get_download_status(&self) -> &DownloadStatusData {
        &self.download_status
    }

    /// Update the download status widget data.
    pub fn update_download_status(&mut self, data: DownloadStatusData) {
        self.download_status = data;
        self.last_updated
            .insert(WidgetType::DownloadStatus, now_millis());
    }

    /// Clear the download status widget.
    pub fn clear_download_status(&mut self) {
        self.download_status = DownloadStatusData::empty();
        self.last_updated
            .insert(WidgetType::DownloadStatus, now_millis());
    }

    /// Get the last updated timestamp for a widget type.
    pub fn last_updated_for(&self, widget_type: WidgetType) -> Option<i64> {
        self.last_updated.get(&widget_type).copied()
    }

    /// Get all widget types.
    pub fn available_widgets(&self) -> &'static [WidgetType] {
        WidgetType::all()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_widget_type_provider_name() {
        assert_eq!(
            WidgetType::ContinuePlaying.provider_name(),
            "ContinuePlayingWidgetProvider"
        );
        assert_eq!(
            WidgetType::DownloadStatus.provider_name(),
            "DownloadStatusWidgetProvider"
        );
    }

    #[test]
    fn test_widget_type_layout_name() {
        assert_eq!(
            WidgetType::ContinuePlaying.layout_name(),
            "widget_continue_playing"
        );
        assert_eq!(
            WidgetType::DownloadStatus.layout_name(),
            "widget_download_status"
        );
    }

    #[test]
    fn test_widget_type_all() {
        let all = WidgetType::all();
        assert_eq!(all.len(), 2);
        assert!(all.contains(&WidgetType::ContinuePlaying));
        assert!(all.contains(&WidgetType::DownloadStatus));
    }

    #[test]
    fn test_widget_type_serialization() {
        let json = serde_json::to_string(&WidgetType::ContinuePlaying).expect("serialize");
        assert!(json.contains("continuePlaying"));

        let deserialized: WidgetType = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized, WidgetType::ContinuePlaying);
    }

    #[test]
    fn test_continue_playing_empty() {
        let data = ContinuePlayingData::empty();
        assert!(!data.has_game);
        assert!(data.game_id.is_none());
        assert!(data.game_name.is_none());
        assert_eq!(data.total_playtime_seconds, 0);
    }

    #[test]
    fn test_continue_playing_for_game() {
        let data = ContinuePlayingData::for_game(
            "game-123",
            "Test Game",
            "com.example.game",
            1700000000000,
            3600,
        );
        assert!(data.has_game);
        assert_eq!(data.game_id.as_deref(), Some("game-123"));
        assert_eq!(data.game_name.as_deref(), Some("Test Game"));
        assert_eq!(data.package_name.as_deref(), Some("com.example.game"));
        assert_eq!(data.total_playtime_seconds, 3600);
    }

    #[test]
    fn test_continue_playing_last_played_label() {
        let mut data = ContinuePlayingData::empty();
        assert_eq!(data.last_played_label(), "Never played");

        let now = now_millis();
        data.last_played_at = Some(now - 30_000); // 30 seconds ago
        assert_eq!(data.last_played_label(), "Just now");

        data.last_played_at = Some(now - 120_000); // 2 minutes ago
        assert_eq!(data.last_played_label(), "2m ago");

        data.last_played_at = Some(now - 7_200_000); // 2 hours ago
        assert_eq!(data.last_played_label(), "2h ago");

        data.last_played_at = Some(now - 172_800_000); // 2 days ago
        assert_eq!(data.last_played_label(), "2d ago");
    }

    #[test]
    fn test_continue_playing_playtime_label() {
        let mut data = ContinuePlayingData::empty();
        assert_eq!(data.playtime_label(), "Not played yet");

        data.total_playtime_seconds = 120; // 2 minutes
        assert_eq!(data.playtime_label(), "2m played");

        data.total_playtime_seconds = 3660; // 1h 1m
        assert_eq!(data.playtime_label(), "1h 1m played");

        data.total_playtime_seconds = 7200; // 2h 0m
        assert_eq!(data.playtime_label(), "2h 0m played");
    }

    #[test]
    fn test_continue_playing_serialization() {
        let data = ContinuePlayingData::for_game("game-1", "Test", "com.test", 1700000000000, 1800);
        let json = serde_json::to_string(&data).expect("serialize");
        assert!(json.contains("gameId"));
        assert!(json.contains("gameName"));
        assert!(json.contains("hasGame"));
        assert!(json.contains("totalPlaytimeSeconds"));

        let deserialized: ContinuePlayingData = serde_json::from_str(&json).expect("deserialize");
        assert!(deserialized.has_game);
        assert_eq!(deserialized.game_id.as_deref(), Some("game-1"));
    }

    #[test]
    fn test_download_status_empty() {
        let data = DownloadStatusData::empty();
        assert_eq!(data.active_count, 0);
        assert_eq!(data.paused_count, 0);
        assert!(!data.has_active());
        assert_eq!(data.progress_percent(), 0.0);
        assert_eq!(data.summary_label(), "No downloads");
    }

    #[test]
    fn test_download_status_has_active() {
        let data = DownloadStatusData {
            active_count: 1,
            ..Default::default()
        };
        assert!(data.has_active());

        let data = DownloadStatusData {
            queued_count: 1,
            ..Default::default()
        };
        assert!(data.has_active());

        let data = DownloadStatusData {
            paused_count: 1,
            ..Default::default()
        };
        assert!(!data.has_active());
    }

    #[test]
    fn test_download_status_progress() {
        let data = DownloadStatusData {
            total_bytes: 1000,
            downloaded_bytes: 750,
            ..Default::default()
        };
        assert_eq!(data.progress_percent(), 75.0);
        assert_eq!(data.progress_label(), "75%");
    }

    #[test]
    fn test_download_status_summary_label() {
        let data = DownloadStatusData {
            active_count: 2,
            queued_count: 1,
            ..Default::default()
        };
        assert_eq!(data.summary_label(), "3 downloading");

        let data = DownloadStatusData {
            paused_count: 2,
            ..Default::default()
        };
        assert_eq!(data.summary_label(), "2 paused");

        let data = DownloadStatusData {
            is_paused: true,
            active_count: 1,
            ..Default::default()
        };
        assert_eq!(data.summary_label(), "Paused");
    }

    #[test]
    fn test_download_status_serialization() {
        let data = DownloadStatusData {
            active_count: 2,
            paused_count: 1,
            queued_count: 3,
            total_bytes: 10000,
            downloaded_bytes: 5000,
            current_game_name: Some("Test Game".into()),
            is_paused: false,
        };
        let json = serde_json::to_string(&data).expect("serialize");
        assert!(json.contains("activeCount"));
        assert!(json.contains("currentGameName"));
        assert!(json.contains("isPaused"));

        let deserialized: DownloadStatusData = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.active_count, 2);
        assert_eq!(deserialized.current_game_name.as_deref(), Some("Test Game"));
    }

    #[test]
    fn test_manager_initial_state() {
        let m = WidgetManager::new();
        assert!(!m.get_continue_playing().has_game);
        assert!(!m.get_download_status().has_active());
    }

    #[test]
    fn test_manager_update_continue_playing() {
        let mut m = WidgetManager::new();
        let data =
            ContinuePlayingData::for_game("game-1", "Test Game", "com.test", now_millis(), 3600);
        m.update_continue_playing(data);

        assert!(m.get_continue_playing().has_game);
        assert_eq!(
            m.get_continue_playing().game_name.as_deref(),
            Some("Test Game")
        );
        assert!(m.last_updated_for(WidgetType::ContinuePlaying).is_some());
    }

    #[test]
    fn test_manager_clear_continue_playing() {
        let mut m = WidgetManager::new();
        m.update_continue_playing(ContinuePlayingData::for_game(
            "game-1",
            "Test",
            "com.test",
            now_millis(),
            0,
        ));
        assert!(m.get_continue_playing().has_game);

        m.clear_continue_playing();
        assert!(!m.get_continue_playing().has_game);
    }

    #[test]
    fn test_manager_update_download_status() {
        let mut m = WidgetManager::new();
        let data = DownloadStatusData {
            active_count: 2,
            total_bytes: 1000,
            downloaded_bytes: 500,
            ..Default::default()
        };
        m.update_download_status(data);

        assert!(m.get_download_status().has_active());
        assert_eq!(m.get_download_status().active_count, 2);
        assert!(m.last_updated_for(WidgetType::DownloadStatus).is_some());
    }

    #[test]
    fn test_manager_clear_download_status() {
        let mut m = WidgetManager::new();
        m.update_download_status(DownloadStatusData {
            active_count: 1,
            ..Default::default()
        });
        assert!(m.get_download_status().has_active());

        m.clear_download_status();
        assert!(!m.get_download_status().has_active());
    }

    #[test]
    fn test_manager_available_widgets() {
        let m = WidgetManager::new();
        let widgets = m.available_widgets();
        assert_eq!(widgets.len(), 2);
    }

    #[test]
    fn test_manager_last_updated_independent() {
        let mut m = WidgetManager::new();

        assert!(m.last_updated_for(WidgetType::ContinuePlaying).is_none());
        assert!(m.last_updated_for(WidgetType::DownloadStatus).is_none());

        m.update_continue_playing(ContinuePlayingData::empty());
        assert!(m.last_updated_for(WidgetType::ContinuePlaying).is_some());
        assert!(m.last_updated_for(WidgetType::DownloadStatus).is_none());
    }
}
