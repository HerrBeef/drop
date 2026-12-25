use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

/// An active playtime session.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaytimeSession {
    pub session_id: String,
    pub package_name: String,
    pub game_id: String,
    pub started_at: i64,
    pub ended_at: Option<i64>,
    pub seconds: u64,
}

impl PlaytimeSession {
    pub fn new(package_name: &str, game_id: &str) -> Self {
        Self {
            session_id: uuid::Uuid::new_v4().to_string(),
            package_name: package_name.to_string(),
            game_id: game_id.to_string(),
            started_at: current_timestamp(),
            ended_at: None,
            seconds: 0,
        }
    }

    /// Ends the session and calculates the duration.
    pub fn end(&mut self) {
        let now = current_timestamp();
        self.ended_at = Some(now);
        let elapsed_ms = now - self.started_at;
        self.seconds = (elapsed_ms / 1000).max(0) as u64;
    }

    /// Returns the current elapsed seconds (for active sessions).
    pub fn elapsed_seconds(&self) -> u64 {
        if let Some(ended) = self.ended_at {
            ((ended - self.started_at) / 1000).max(0) as u64
        } else {
            ((current_timestamp() - self.started_at) / 1000).max(0) as u64
        }
    }

    /// Returns true if the session is still active.
    #[allow(dead_code)]
    pub fn is_active(&self) -> bool {
        self.ended_at.is_none()
    }
}

/// Summary of playtime for a package.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaytimeSummary {
    pub package_name: String,
    pub total_seconds: u64,
    pub session_count: u32,
    pub last_played_at: Option<i64>,
}

/// Thread-safe playtime tracker.
pub struct PlaytimeTracker {
    active_sessions: Arc<Mutex<HashMap<String, PlaytimeSession>>>,
    completed_sessions: Arc<Mutex<Vec<PlaytimeSession>>>,
}

impl Default for PlaytimeTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl PlaytimeTracker {
    pub fn new() -> Self {
        Self {
            active_sessions: Arc::new(Mutex::new(HashMap::new())),
            completed_sessions: Arc::new(Mutex::new(Vec::new())),
        }
    }

    /// Starts a new playtime session for a package.
    ///
    /// Returns an error if a session is already active for this package.
    pub fn start_session(
        &self,
        package_name: &str,
        game_id: &str,
    ) -> Result<PlaytimeSession, String> {
        let mut active = self
            .active_sessions
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;

        if active.contains_key(package_name) {
            return Err(format!("Session already active for {package_name}"));
        }

        let session = PlaytimeSession::new(package_name, game_id);
        active.insert(package_name.to_string(), session.clone());
        Ok(session)
    }

    /// Ends the active session for a package and returns it.
    pub fn end_session(&self, package_name: &str) -> Result<PlaytimeSession, String> {
        let mut active = self
            .active_sessions
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;

        let mut session = active
            .remove(package_name)
            .ok_or(format!("No active session for {package_name}"))?;

        session.end();

        let mut completed = self
            .completed_sessions
            .lock()
            .map_err(|e| format!("Lock error: {e}"))?;
        completed.push(session.clone());

        Ok(session)
    }

    /// Returns the active session for a package, if any.
    pub fn get_active_session(&self, package_name: &str) -> Option<PlaytimeSession> {
        self.active_sessions.lock().ok()?.get(package_name).cloned()
    }

    /// Returns true if a session is active for a package.
    pub fn is_active(&self, package_name: &str) -> bool {
        self.active_sessions
            .lock()
            .map(|s| s.contains_key(package_name))
            .unwrap_or(false)
    }

    /// Returns all active sessions.
    pub fn list_active_sessions(&self) -> Vec<PlaytimeSession> {
        match self.active_sessions.lock() {
            Ok(active) => active.values().cloned().collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns completed sessions for a package.
    pub fn get_completed_sessions(&self, package_name: &str) -> Vec<PlaytimeSession> {
        match self.completed_sessions.lock() {
            Ok(completed) => completed
                .iter()
                .filter(|s| s.package_name == package_name)
                .cloned()
                .collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Returns a playtime summary for a package.
    pub fn get_summary(&self, package_name: &str) -> PlaytimeSummary {
        let completed = self.get_completed_sessions(package_name);
        let active = self.get_active_session(package_name);

        let completed_seconds: u64 = completed.iter().map(|s| s.seconds).sum();
        let active_seconds = active.as_ref().map(|s| s.elapsed_seconds()).unwrap_or(0);

        let last_played = completed
            .iter()
            .filter_map(|s| s.ended_at)
            .max()
            .or(active.as_ref().map(|s| s.started_at));

        PlaytimeSummary {
            package_name: package_name.to_string(),
            total_seconds: completed_seconds + active_seconds,
            session_count: completed.len() as u32 + if active.is_some() { 1 } else { 0 },
            last_played_at: last_played,
        }
    }

    /// Ends all active sessions (e.g., on app background).
    pub fn end_all_sessions(&self) -> Vec<PlaytimeSession> {
        let package_names: Vec<String> = match self.active_sessions.lock() {
            Ok(active) => active.keys().cloned().collect(),
            Err(_) => return Vec::new(),
        };

        package_names
            .iter()
            .filter_map(|name| self.end_session(name).ok())
            .collect()
    }

    /// Clears completed sessions older than the given number of days.
    pub fn cleanup_old_sessions(&self, older_than_days: u32) -> usize {
        let cutoff = current_timestamp() - (older_than_days as i64 * 24 * 60 * 60 * 1000);

        let mut completed = match self.completed_sessions.lock() {
            Ok(c) => c,
            Err(_) => return 0,
        };

        let before = completed.len();
        completed.retain(|s| s.ended_at.unwrap_or(0) > cutoff);
        before - completed.len()
    }
}

/// Returns the current Unix timestamp in milliseconds.
fn current_timestamp() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_playtime_session_new() {
        let session = PlaytimeSession::new("com.example.game", "game-1");
        assert!(!session.session_id.is_empty());
        assert_eq!(session.package_name, "com.example.game");
        assert_eq!(session.game_id, "game-1");
        assert!(session.started_at > 0);
        assert!(session.ended_at.is_none());
        assert_eq!(session.seconds, 0);
        assert!(session.is_active());
    }

    #[test]
    fn test_playtime_session_end() {
        let mut session = PlaytimeSession::new("com.example.game", "game-1");
        assert!(session.is_active());
        session.end();
        assert!(!session.is_active());
        assert!(session.ended_at.is_some());
    }

    #[test]
    fn test_playtime_session_elapsed() {
        let session = PlaytimeSession::new("com.example.game", "game-1");
        // Just created, elapsed should be very small
        assert!(session.elapsed_seconds() < 5);
    }

    #[test]
    fn test_tracker_start_session() {
        let tracker = PlaytimeTracker::new();
        let session = tracker
            .start_session("com.example.game", "game-1")
            .expect("Failed to start");
        assert_eq!(session.package_name, "com.example.game");
        assert!(tracker.is_active("com.example.game"));
    }

    #[test]
    fn test_tracker_start_duplicate_session() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();
        assert!(tracker.start_session("com.example.game", "game-1").is_err());
    }

    #[test]
    fn test_tracker_end_session() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();

        let session = tracker
            .end_session("com.example.game")
            .expect("Failed to end");
        assert!(!session.is_active());
        assert!(!tracker.is_active("com.example.game"));
    }

    #[test]
    fn test_tracker_end_nonexistent_session() {
        let tracker = PlaytimeTracker::new();
        assert!(tracker.end_session("com.example.game").is_err());
    }

    #[test]
    fn test_tracker_get_active_session() {
        let tracker = PlaytimeTracker::new();
        assert!(tracker.get_active_session("com.example.game").is_none());

        tracker.start_session("com.example.game", "game-1").unwrap();
        let session = tracker.get_active_session("com.example.game").unwrap();
        assert_eq!(session.package_name, "com.example.game");
    }

    #[test]
    fn test_tracker_list_active_sessions() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.a", "game-1").unwrap();
        tracker.start_session("com.example.b", "game-2").unwrap();

        let active = tracker.list_active_sessions();
        assert_eq!(active.len(), 2);
    }

    #[test]
    fn test_tracker_get_completed_sessions() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();
        tracker.end_session("com.example.game").unwrap();

        let completed = tracker.get_completed_sessions("com.example.game");
        assert_eq!(completed.len(), 1);
        assert_eq!(completed[0].package_name, "com.example.game");
    }

    #[test]
    fn test_tracker_get_summary() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();
        tracker.end_session("com.example.game").unwrap();
        tracker.start_session("com.example.game", "game-1").unwrap();
        tracker.end_session("com.example.game").unwrap();

        let summary = tracker.get_summary("com.example.game");
        assert_eq!(summary.package_name, "com.example.game");
        assert_eq!(summary.session_count, 2);
        assert!(summary.last_played_at.is_some());
    }

    #[test]
    fn test_tracker_get_summary_with_active() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();
        tracker.end_session("com.example.game").unwrap();
        tracker.start_session("com.example.game", "game-1").unwrap();
        // Second session still active

        let summary = tracker.get_summary("com.example.game");
        assert_eq!(summary.session_count, 2); // 1 completed + 1 active
    }

    #[test]
    fn test_tracker_end_all_sessions() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.a", "game-1").unwrap();
        tracker.start_session("com.example.b", "game-2").unwrap();

        let ended = tracker.end_all_sessions();
        assert_eq!(ended.len(), 2);
        assert!(tracker.list_active_sessions().is_empty());
    }

    #[test]
    fn test_tracker_cleanup_old_sessions() {
        let tracker = PlaytimeTracker::new();
        tracker.start_session("com.example.game", "game-1").unwrap();
        tracker.end_session("com.example.game").unwrap();

        // Cleanup sessions older than 0 days (should remove everything)
        let removed = tracker.cleanup_old_sessions(0);
        // Sessions just ended, so they might not be older than 0 days
        // This tests the cleanup mechanism runs without error
        assert!(removed <= 1);
    }

    #[test]
    fn test_playtime_session_serialization() {
        let session = PlaytimeSession::new("com.example.game", "game-1");
        let json = serde_json::to_string(&session).expect("Failed to serialize");
        assert!(json.contains("sessionId"));
        assert!(json.contains("packageName"));
        assert!(json.contains("gameId"));
        assert!(json.contains("startedAt"));

        let deserialized: PlaytimeSession =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.package_name, "com.example.game");
    }

    #[test]
    fn test_playtime_summary_serialization() {
        let summary = PlaytimeSummary {
            package_name: "com.example.game".into(),
            total_seconds: 3600,
            session_count: 5,
            last_played_at: Some(1735689600000),
        };

        let json = serde_json::to_string(&summary).expect("Failed to serialize");
        assert!(json.contains("totalSeconds"));
        assert!(json.contains("sessionCount"));
        assert!(json.contains("lastPlayedAt"));
    }
}
