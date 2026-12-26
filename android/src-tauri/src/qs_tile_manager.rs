use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

/// Returns the current Unix timestamp in milliseconds.
fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// State of the Quick Settings tile.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum QsTileState {
    /// Downloads are actively running
    Active,
    /// Downloads are paused
    Paused,
    /// No active downloads
    Idle,
}

impl QsTileState {
    /// Returns the icon resource name for this state.
    pub fn icon_name(&self) -> &'static str {
        match self {
            Self::Active => "ic_qs_download_active",
            Self::Paused => "ic_qs_download_paused",
            Self::Idle => "ic_qs_download_idle",
        }
    }

    /// Returns the label for this state.
    pub fn label(&self) -> &'static str {
        match self {
            Self::Active => "Downloading",
            Self::Paused => "Paused",
            Self::Idle => "Downloads",
        }
    }

    /// Returns the Android TileService state constant.
    /// 0 = STATE_UNAVAILABLE, 1 = STATE_INACTIVE, 2 = STATE_ACTIVE
    pub fn android_tile_state(&self) -> i32 {
        match self {
            Self::Active => 2, // STATE_ACTIVE
            Self::Paused => 1, // STATE_INACTIVE
            Self::Idle => 1,   // STATE_INACTIVE
        }
    }
}

/// Summary of download activity for the QS tile.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QsTileDownloadSummary {
    pub active_count: usize,
    pub paused_count: usize,
    pub queued_count: usize,
    pub total_bytes: u64,
    pub downloaded_bytes: u64,
}

impl QsTileDownloadSummary {
    /// Returns the overall progress percentage (0.0 - 100.0).
    pub fn progress_percent(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        (self.downloaded_bytes as f64 / self.total_bytes as f64) * 100.0
    }

    /// Returns true if there are any active or queued downloads.
    pub fn has_active(&self) -> bool {
        self.active_count > 0 || self.queued_count > 0
    }

    /// Returns true if there are any paused downloads.
    pub fn has_paused(&self) -> bool {
        self.paused_count > 0
    }
}

/// Manages the Quick Settings tile state.
#[derive(Debug)]
pub struct QsTileManager {
    /// Whether downloads are globally paused via the tile
    globally_paused: bool,
    /// Last known download summary
    last_summary: QsTileDownloadSummary,
    /// Timestamp of last state update
    last_updated: i64,
}

impl Default for QsTileManager {
    fn default() -> Self {
        Self::new()
    }
}

impl QsTileManager {
    pub fn new() -> Self {
        Self {
            globally_paused: false,
            last_summary: QsTileDownloadSummary::default(),
            last_updated: now_millis(),
        }
    }

    /// Get the current tile state based on download summary and pause state.
    pub fn get_state(&self) -> QsTileState {
        if self.globally_paused || self.last_summary.has_paused() {
            QsTileState::Paused
        } else if self.last_summary.has_active() {
            QsTileState::Active
        } else {
            QsTileState::Idle
        }
    }

    /// Check if downloads are globally paused.
    pub fn is_globally_paused(&self) -> bool {
        self.globally_paused
    }

    /// Set the global pause state.
    pub fn set_globally_paused(&mut self, paused: bool) {
        self.globally_paused = paused;
        self.last_updated = now_millis();
    }

    /// Toggle the global pause state. Returns the new state.
    pub fn toggle_pause(&mut self) -> bool {
        self.globally_paused = !self.globally_paused;
        self.last_updated = now_millis();
        self.globally_paused
    }

    /// Update the download summary (called when download states change).
    pub fn update_summary(&mut self, summary: QsTileDownloadSummary) {
        self.last_summary = summary;
        self.last_updated = now_millis();
    }

    /// Get the last known download summary.
    pub fn get_summary(&self) -> &QsTileDownloadSummary {
        &self.last_summary
    }

    /// Get the timestamp of the last state update.
    #[allow(dead_code)]
    pub fn last_updated(&self) -> i64 {
        self.last_updated
    }

    /// Get the tile label text (includes download count if active).
    pub fn get_label(&self) -> String {
        let state = self.get_state();
        match state {
            QsTileState::Active => {
                let count = self.last_summary.active_count + self.last_summary.queued_count;
                if count > 1 {
                    format!("{} ({} downloads)", state.label(), count)
                } else {
                    format!("{} (1 download)", state.label())
                }
            }
            QsTileState::Paused => {
                let count = self.last_summary.paused_count;
                if count > 1 {
                    format!("{} ({} paused)", state.label(), count)
                } else if count == 1 {
                    format!("{} (1 paused)", state.label())
                } else {
                    state.label().to_string()
                }
            }
            QsTileState::Idle => state.label().to_string(),
        }
    }

    /// Get the tile subtitle (progress info).
    pub fn get_subtitle(&self) -> Option<String> {
        let state = self.get_state();
        match state {
            QsTileState::Active => {
                let progress = self.last_summary.progress_percent();
                Some(format!("{:.0}%", progress))
            }
            QsTileState::Paused => Some("Tap to resume".to_string()),
            QsTileState::Idle => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_qs_tile_state_icon_name() {
        assert_eq!(QsTileState::Active.icon_name(), "ic_qs_download_active");
        assert_eq!(QsTileState::Paused.icon_name(), "ic_qs_download_paused");
        assert_eq!(QsTileState::Idle.icon_name(), "ic_qs_download_idle");
    }

    #[test]
    fn test_qs_tile_state_label() {
        assert_eq!(QsTileState::Active.label(), "Downloading");
        assert_eq!(QsTileState::Paused.label(), "Paused");
        assert_eq!(QsTileState::Idle.label(), "Downloads");
    }

    #[test]
    fn test_qs_tile_state_android_tile_state() {
        assert_eq!(QsTileState::Active.android_tile_state(), 2); // STATE_ACTIVE
        assert_eq!(QsTileState::Paused.android_tile_state(), 1); // STATE_INACTIVE
        assert_eq!(QsTileState::Idle.android_tile_state(), 1); // STATE_INACTIVE
    }

    #[test]
    fn test_qs_tile_state_serialization() {
        let json = serde_json::to_string(&QsTileState::Active).expect("serialize");
        assert!(json.contains("active"));

        let deserialized: QsTileState = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized, QsTileState::Active);
    }

    #[test]
    fn test_download_summary_default() {
        let s = QsTileDownloadSummary::default();
        assert_eq!(s.active_count, 0);
        assert_eq!(s.paused_count, 0);
        assert_eq!(s.queued_count, 0);
        assert!(!s.has_active());
        assert!(!s.has_paused());
        assert_eq!(s.progress_percent(), 0.0);
    }

    #[test]
    fn test_download_summary_has_active() {
        let s = QsTileDownloadSummary {
            active_count: 1,
            ..Default::default()
        };
        assert!(s.has_active());

        let s = QsTileDownloadSummary {
            queued_count: 1,
            ..Default::default()
        };
        assert!(s.has_active());

        let s = QsTileDownloadSummary {
            paused_count: 1,
            ..Default::default()
        };
        assert!(!s.has_active());
    }

    #[test]
    fn test_download_summary_has_paused() {
        let s = QsTileDownloadSummary {
            paused_count: 1,
            ..Default::default()
        };
        assert!(s.has_paused());

        let s = QsTileDownloadSummary {
            active_count: 1,
            ..Default::default()
        };
        assert!(!s.has_paused());
    }

    #[test]
    fn test_download_summary_progress() {
        let s = QsTileDownloadSummary {
            total_bytes: 1000,
            downloaded_bytes: 500,
            ..Default::default()
        };
        assert_eq!(s.progress_percent(), 50.0);

        let s = QsTileDownloadSummary {
            total_bytes: 0,
            downloaded_bytes: 0,
            ..Default::default()
        };
        assert_eq!(s.progress_percent(), 0.0);
    }

    #[test]
    fn test_manager_initial_state() {
        let m = QsTileManager::new();
        assert_eq!(m.get_state(), QsTileState::Idle);
        assert!(!m.is_globally_paused());
    }

    #[test]
    fn test_manager_active_state() {
        let mut m = QsTileManager::new();
        m.update_summary(QsTileDownloadSummary {
            active_count: 2,
            total_bytes: 1000,
            downloaded_bytes: 500,
            ..Default::default()
        });
        assert_eq!(m.get_state(), QsTileState::Active);
    }

    #[test]
    fn test_manager_paused_state() {
        let mut m = QsTileManager::new();
        m.update_summary(QsTileDownloadSummary {
            paused_count: 1,
            ..Default::default()
        });
        assert_eq!(m.get_state(), QsTileState::Paused);
    }

    #[test]
    fn test_manager_global_pause() {
        let mut m = QsTileManager::new();
        m.update_summary(QsTileDownloadSummary {
            active_count: 1,
            ..Default::default()
        });
        assert_eq!(m.get_state(), QsTileState::Active);

        m.set_globally_paused(true);
        assert_eq!(m.get_state(), QsTileState::Paused);
        assert!(m.is_globally_paused());

        m.set_globally_paused(false);
        assert_eq!(m.get_state(), QsTileState::Active);
    }

    #[test]
    fn test_manager_toggle_pause() {
        let mut m = QsTileManager::new();
        assert!(!m.is_globally_paused());

        let paused = m.toggle_pause();
        assert!(paused);
        assert!(m.is_globally_paused());

        let paused = m.toggle_pause();
        assert!(!paused);
        assert!(!m.is_globally_paused());
    }

    #[test]
    fn test_manager_get_label_active() {
        let mut m = QsTileManager::new();
        m.update_summary(QsTileDownloadSummary {
            active_count: 3,
            ..Default::default()
        });
        assert_eq!(m.get_label(), "Downloading (3 downloads)");

        m.update_summary(QsTileDownloadSummary {
            active_count: 1,
            ..Default::default()
        });
        assert_eq!(m.get_label(), "Downloading (1 download)");
    }

    #[test]
    fn test_manager_get_label_paused() {
        let mut m = QsTileManager::new();
        m.update_summary(QsTileDownloadSummary {
            paused_count: 2,
            ..Default::default()
        });
        assert_eq!(m.get_label(), "Paused (2 paused)");

        m.update_summary(QsTileDownloadSummary {
            paused_count: 1,
            ..Default::default()
        });
        assert_eq!(m.get_label(), "Paused (1 paused)");
    }

    #[test]
    fn test_manager_get_label_idle() {
        let m = QsTileManager::new();
        assert_eq!(m.get_label(), "Downloads");
    }

    #[test]
    fn test_manager_get_subtitle() {
        let mut m = QsTileManager::new();

        // Idle — no subtitle
        assert!(m.get_subtitle().is_none());

        // Active — progress subtitle
        m.update_summary(QsTileDownloadSummary {
            active_count: 1,
            total_bytes: 1000,
            downloaded_bytes: 750,
            ..Default::default()
        });
        assert_eq!(m.get_subtitle(), Some("75%".to_string()));

        // Paused — tap to resume
        m.set_globally_paused(true);
        assert_eq!(m.get_subtitle(), Some("Tap to resume".to_string()));
    }

    #[test]
    fn test_manager_last_updated() {
        let m = QsTileManager::new();
        let before = m.last_updated();
        assert!(before > 0);
    }

    #[test]
    fn test_download_summary_serialization() {
        let s = QsTileDownloadSummary {
            active_count: 2,
            paused_count: 1,
            queued_count: 3,
            total_bytes: 10000,
            downloaded_bytes: 5000,
        };
        let json = serde_json::to_string(&s).expect("serialize");
        assert!(json.contains("activeCount"));
        assert!(json.contains("pausedCount"));
        assert!(json.contains("totalBytes"));

        let deserialized: QsTileDownloadSummary = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.active_count, 2);
        assert_eq!(deserialized.total_bytes, 10000);
    }
}
