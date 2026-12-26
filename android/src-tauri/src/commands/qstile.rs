use tauri::State;

use crate::qs_tile_manager::{QsTileDownloadSummary, QsTileManager, QsTileState};

/// Managed QS tile manager state.
pub struct ManagedQsTileManager(pub std::sync::Mutex<QsTileManager>);

/// Response containing the full QS tile state.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QsTileStateResponse {
    pub state: QsTileState,
    pub label: String,
    pub subtitle: Option<String>,
    pub icon_name: String,
    pub android_tile_state: i32,
    pub is_globally_paused: bool,
    pub summary: QsTileDownloadSummary,
}

/// Get the current QS tile state.
#[tauri::command]
pub fn qs_tile_get_state(
    manager: State<ManagedQsTileManager>,
) -> Result<QsTileStateResponse, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;

    let state = m.get_state();
    Ok(QsTileStateResponse {
        state,
        label: m.get_label(),
        subtitle: m.get_subtitle(),
        icon_name: state.icon_name().to_string(),
        android_tile_state: state.android_tile_state(),
        is_globally_paused: m.is_globally_paused(),
        summary: m.get_summary().clone(),
    })
}

/// Toggle the global pause state (called from tile tap).
/// Returns the new pause state.
#[tauri::command]
pub fn qs_tile_toggle_pause(manager: State<ManagedQsTileManager>) -> Result<bool, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    Ok(m.toggle_pause())
}

/// Set the global pause state.
#[tauri::command]
pub fn qs_tile_set_paused(
    manager: State<ManagedQsTileManager>,
    paused: bool,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    m.set_globally_paused(paused);
    Ok(())
}

/// Check if downloads are globally paused.
#[tauri::command]
pub fn qs_tile_is_paused(manager: State<ManagedQsTileManager>) -> Result<bool, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    Ok(m.is_globally_paused())
}

/// Update the download summary (called when download states change).
#[tauri::command]
pub fn qs_tile_update_summary(
    manager: State<ManagedQsTileManager>,
    summary: QsTileDownloadSummary,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    m.update_summary(summary);
    Ok(())
}

/// Get the current download summary.
#[tauri::command]
pub fn qs_tile_get_summary(
    manager: State<ManagedQsTileManager>,
) -> Result<QsTileDownloadSummary, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    Ok(m.get_summary().clone())
}

/// Get the tile label text.
#[tauri::command]
pub fn qs_tile_get_label(manager: State<ManagedQsTileManager>) -> Result<String, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    Ok(m.get_label())
}

/// Get the tile subtitle text.
#[tauri::command]
pub fn qs_tile_get_subtitle(
    manager: State<ManagedQsTileManager>,
) -> Result<Option<String>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock QS tile manager: {e}"))?;
    Ok(m.get_subtitle())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manager_operations() {
        let manager = ManagedQsTileManager(std::sync::Mutex::new(QsTileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        // Initial state
        assert_eq!(m.get_state(), QsTileState::Idle);
        assert!(!m.is_globally_paused());

        // Update summary to active
        m.update_summary(QsTileDownloadSummary {
            active_count: 2,
            total_bytes: 1000,
            downloaded_bytes: 500,
            ..Default::default()
        });
        assert_eq!(m.get_state(), QsTileState::Active);
        assert_eq!(m.get_label(), "Downloading (2 downloads)");
        assert_eq!(m.get_subtitle(), Some("50%".to_string()));

        // Toggle pause
        let paused = m.toggle_pause();
        assert!(paused);
        assert_eq!(m.get_state(), QsTileState::Paused);
        assert_eq!(m.get_subtitle(), Some("Tap to resume".to_string()));

        // Toggle back
        let paused = m.toggle_pause();
        assert!(!paused);
        assert_eq!(m.get_state(), QsTileState::Active);
    }

    #[test]
    fn test_state_response_serialization() {
        let response = QsTileStateResponse {
            state: QsTileState::Active,
            label: "Downloading (2 downloads)".into(),
            subtitle: Some("50%".into()),
            icon_name: "ic_qs_download_active".into(),
            android_tile_state: 2,
            is_globally_paused: false,
            summary: QsTileDownloadSummary {
                active_count: 2,
                total_bytes: 1000,
                downloaded_bytes: 500,
                ..Default::default()
            },
        };

        let json = serde_json::to_string(&response).expect("serialize");
        assert!(json.contains("\"state\":\"active\""));
        assert!(json.contains("iconName"));
        assert!(json.contains("androidTileState"));
        assert!(json.contains("isGloballyPaused"));

        let deserialized: QsTileStateResponse = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.state, QsTileState::Active);
        assert_eq!(deserialized.android_tile_state, 2);
    }

    #[test]
    fn test_manager_set_paused() {
        let manager = ManagedQsTileManager(std::sync::Mutex::new(QsTileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        m.set_globally_paused(true);
        assert!(m.is_globally_paused());
        assert_eq!(m.get_state(), QsTileState::Paused);

        m.set_globally_paused(false);
        assert!(!m.is_globally_paused());
        assert_eq!(m.get_state(), QsTileState::Idle);
    }

    #[test]
    fn test_manager_summary_update() {
        let manager = ManagedQsTileManager(std::sync::Mutex::new(QsTileManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        let summary = QsTileDownloadSummary {
            active_count: 1,
            paused_count: 2,
            queued_count: 3,
            total_bytes: 10000,
            downloaded_bytes: 2500,
        };
        m.update_summary(summary.clone());

        let retrieved = m.get_summary();
        assert_eq!(retrieved.active_count, 1);
        assert_eq!(retrieved.paused_count, 2);
        assert_eq!(retrieved.queued_count, 3);
        assert_eq!(retrieved.total_bytes, 10000);
        assert_eq!(retrieved.downloaded_bytes, 2500);
    }
}
