use tauri::State;

use crate::widget_manager::{ContinuePlayingData, DownloadStatusData, WidgetManager, WidgetType};

/// Managed widget manager state.
pub struct ManagedWidgetManager(pub std::sync::Mutex<WidgetManager>);

/// Information about an available widget.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WidgetInfo {
    pub widget_type: WidgetType,
    pub provider_name: String,
    pub layout_name: String,
    pub last_updated: Option<i64>,
}

/// List all available widgets.
#[tauri::command]
pub fn widgets_list(manager: State<ManagedWidgetManager>) -> Result<Vec<WidgetInfo>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;

    Ok(m.available_widgets()
        .iter()
        .map(|wt| WidgetInfo {
            widget_type: *wt,
            provider_name: wt.provider_name().to_string(),
            layout_name: wt.layout_name().to_string(),
            last_updated: m.last_updated_for(*wt),
        })
        .collect())
}

/// Get the continue playing widget data.
#[tauri::command]
pub fn widgets_get_continue_playing(
    manager: State<ManagedWidgetManager>,
) -> Result<ContinuePlayingData, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    Ok(m.get_continue_playing().clone())
}

/// Update the continue playing widget data.
#[tauri::command]
pub fn widgets_update_continue_playing(
    manager: State<ManagedWidgetManager>,
    data: ContinuePlayingData,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    m.update_continue_playing(data);
    Ok(())
}

/// Set the continue playing widget to a specific game.
#[tauri::command]
pub fn widgets_set_continue_playing_game(
    manager: State<ManagedWidgetManager>,
    game_id: String,
    game_name: String,
    package_name: String,
    total_playtime_seconds: u64,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    let data = ContinuePlayingData::for_game(
        &game_id,
        &game_name,
        &package_name,
        crate::widget_manager::now_millis(),
        total_playtime_seconds,
    );
    m.update_continue_playing(data);
    Ok(())
}

/// Clear the continue playing widget.
#[tauri::command]
pub fn widgets_clear_continue_playing(manager: State<ManagedWidgetManager>) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    m.clear_continue_playing();
    Ok(())
}

/// Get the download status widget data.
#[tauri::command]
pub fn widgets_get_download_status(
    manager: State<ManagedWidgetManager>,
) -> Result<DownloadStatusData, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    Ok(m.get_download_status().clone())
}

/// Update the download status widget data.
#[tauri::command]
pub fn widgets_update_download_status(
    manager: State<ManagedWidgetManager>,
    data: DownloadStatusData,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    m.update_download_status(data);
    Ok(())
}

/// Clear the download status widget.
#[tauri::command]
pub fn widgets_clear_download_status(manager: State<ManagedWidgetManager>) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock widget manager: {e}"))?;
    m.clear_download_status();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manager_operations() {
        let manager = ManagedWidgetManager(std::sync::Mutex::new(WidgetManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        // Initial state
        assert!(!m.get_continue_playing().has_game);
        assert!(!m.get_download_status().has_active());

        // Update continue playing
        m.update_continue_playing(ContinuePlayingData::for_game(
            "game-1",
            "Test Game",
            "com.test",
            1700000000000,
            3600,
        ));
        assert!(m.get_continue_playing().has_game);
        assert_eq!(
            m.get_continue_playing().game_name.as_deref(),
            Some("Test Game")
        );

        // Update download status
        m.update_download_status(DownloadStatusData {
            active_count: 2,
            total_bytes: 1000,
            downloaded_bytes: 500,
            ..Default::default()
        });
        assert!(m.get_download_status().has_active());
        assert_eq!(m.get_download_status().active_count, 2);

        // Clear
        m.clear_continue_playing();
        assert!(!m.get_continue_playing().has_game);

        m.clear_download_status();
        assert!(!m.get_download_status().has_active());
    }

    #[test]
    fn test_widget_info_serialization() {
        let info = WidgetInfo {
            widget_type: WidgetType::ContinuePlaying,
            provider_name: "ContinuePlayingWidgetProvider".into(),
            layout_name: "widget_continue_playing".into(),
            last_updated: Some(1700000000000),
        };

        let json = serde_json::to_string(&info).expect("serialize");
        assert!(json.contains("widgetType"));
        assert!(json.contains("providerName"));
        assert!(json.contains("layoutName"));
        assert!(json.contains("lastUpdated"));

        let deserialized: WidgetInfo = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.widget_type, WidgetType::ContinuePlaying);
    }

    #[test]
    fn test_available_widgets() {
        let manager = ManagedWidgetManager(std::sync::Mutex::new(WidgetManager::new()));
        let m = manager.0.lock().expect("lock failed");

        let widgets = m.available_widgets();
        assert_eq!(widgets.len(), 2);
        assert!(widgets.contains(&WidgetType::ContinuePlaying));
        assert!(widgets.contains(&WidgetType::DownloadStatus));
    }

    #[test]
    fn test_last_updated_tracking() {
        let manager = ManagedWidgetManager(std::sync::Mutex::new(WidgetManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        assert!(m.last_updated_for(WidgetType::ContinuePlaying).is_none());

        m.update_continue_playing(ContinuePlayingData::empty());
        assert!(m.last_updated_for(WidgetType::ContinuePlaying).is_some());
        assert!(m.last_updated_for(WidgetType::DownloadStatus).is_none());
    }
}
