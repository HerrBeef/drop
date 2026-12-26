use tauri::State;

use crate::android::tv_detector::detect_tv_capabilities;
use crate::tv_mode_manager::{DpadDirection, FocusState, TvCapabilities, TvModeManager};

/// Managed TV mode manager state.
pub struct ManagedTvModeManager(pub std::sync::Mutex<TvModeManager>);

/// Response containing TV mode state.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TvModeStateResponse {
    pub capabilities: TvCapabilities,
    pub is_tv_mode: bool,
    pub focus_state: FocusState,
    pub ui_scale_factor: f32,
    pub min_focus_target_size_dp: u32,
}

/// Get the full TV mode state.
#[tauri::command]
pub fn tv_mode_get_state(
    manager: State<ManagedTvModeManager>,
) -> Result<TvModeStateResponse, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;

    Ok(TvModeStateResponse {
        capabilities: m.capabilities().clone(),
        is_tv_mode: m.is_tv_mode(),
        focus_state: m.focus_state().clone(),
        ui_scale_factor: m.ui_scale_factor(),
        min_focus_target_size_dp: m.min_focus_target_size_dp(),
    })
}

/// Check if the device is an Android TV.
#[tauri::command]
pub fn tv_mode_is_tv(manager: State<ManagedTvModeManager>) -> Result<bool, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.capabilities().is_tv)
}

/// Check if TV mode is enabled.
#[tauri::command]
pub fn tv_mode_is_enabled(manager: State<ManagedTvModeManager>) -> Result<bool, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.is_tv_mode())
}

/// Enable or disable TV mode.
#[tauri::command]
pub fn tv_mode_set_enabled(
    manager: State<ManagedTvModeManager>,
    enabled: bool,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    m.set_tv_mode(enabled);
    Ok(())
}

/// Get the device capabilities.
#[tauri::command]
pub fn tv_mode_get_capabilities(
    manager: State<ManagedTvModeManager>,
) -> Result<TvCapabilities, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.capabilities().clone())
}

/// Detect TV capabilities from the system (refreshes the manager).
#[tauri::command]
pub fn tv_mode_detect_capabilities(
    manager: State<ManagedTvModeManager>,
) -> Result<TvCapabilities, String> {
    let caps = detect_tv_capabilities();
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    *m = TvModeManager::new(caps.clone());
    Ok(caps)
}

/// Handle a D-pad key press. Returns true if the event was handled.
#[tauri::command]
pub fn tv_mode_handle_dpad_key(
    manager: State<ManagedTvModeManager>,
    direction: String,
) -> Result<bool, String> {
    let dir = match direction.as_str() {
        "up" => DpadDirection::Up,
        "down" => DpadDirection::Down,
        "left" => DpadDirection::Left,
        "right" => DpadDirection::Right,
        "center" => DpadDirection::Center,
        "back" => DpadDirection::Back,
        _ => return Err(format!("Invalid direction: {direction}")),
    };

    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.handle_dpad_key(dir))
}

/// Handle a D-pad key press by Android key code.
#[tauri::command]
pub fn tv_mode_handle_key_code(
    manager: State<ManagedTvModeManager>,
    key_code: i32,
) -> Result<bool, String> {
    let dir = DpadDirection::from_key_code(key_code)
        .ok_or_else(|| format!("Unknown key code: {key_code}"))?;

    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.handle_dpad_key(dir))
}

/// Get the current focus state.
#[tauri::command]
pub fn tv_mode_get_focus_state(manager: State<ManagedTvModeManager>) -> Result<FocusState, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.focus_state().clone())
}

/// Set the total number of focusable items.
#[tauri::command]
pub fn tv_mode_set_total_items(
    manager: State<ManagedTvModeManager>,
    count: usize,
) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    m.set_total_items(count);
    Ok(())
}

/// Set focus to a specific index.
#[tauri::command]
pub fn tv_mode_set_focus(
    manager: State<ManagedTvModeManager>,
    index: usize,
) -> Result<bool, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.focus_state_mut().set_focus(index))
}

/// Clear the current focus.
#[tauri::command]
pub fn tv_mode_clear_focus(manager: State<ManagedTvModeManager>) -> Result<(), String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    m.focus_state_mut().clear_focus();
    Ok(())
}

/// Get the recommended UI scale factor.
#[tauri::command]
pub fn tv_mode_get_ui_scale(manager: State<ManagedTvModeManager>) -> Result<f32, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock TV mode manager: {e}"))?;
    Ok(m.ui_scale_factor())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_manager_operations() {
        let manager = ManagedTvModeManager(std::sync::Mutex::new(TvModeManager::tv()));
        let mut m = manager.0.lock().expect("lock failed");

        assert!(m.is_tv_mode());
        assert!(m.capabilities().is_tv);

        // Set total items
        m.set_total_items(5);
        assert_eq!(m.focus_state().total_items, 5);
        assert_eq!(m.focus_state().focused_index, Some(0));

        // Handle D-pad
        assert!(m.handle_dpad_key(DpadDirection::Down));
        assert_eq!(m.focus_state().focused_index, Some(1));

        // Disable TV mode
        m.set_tv_mode(false);
        assert!(!m.is_tv_mode());
        assert!(m.focus_state().focused_index.is_none());
    }

    #[test]
    fn test_state_response_serialization() {
        let response = TvModeStateResponse {
            capabilities: TvCapabilities::tv(),
            is_tv_mode: true,
            focus_state: FocusState::new(),
            ui_scale_factor: 1.5,
            min_focus_target_size_dp: 48,
        };

        let json = serde_json::to_string(&response).expect("serialize");
        assert!(json.contains("capabilities"));
        assert!(json.contains("isTvMode"));
        assert!(json.contains("focusState"));
        assert!(json.contains("uiScaleFactor"));
        assert!(json.contains("minFocusTargetSizeDp"));

        let deserialized: TvModeStateResponse = serde_json::from_str(&json).expect("deserialize");
        assert!(deserialized.is_tv_mode);
        assert_eq!(deserialized.ui_scale_factor, 1.5);
    }

    #[test]
    fn test_non_tv_manager() {
        let manager = ManagedTvModeManager(std::sync::Mutex::new(TvModeManager::non_tv()));
        let m = manager.0.lock().expect("lock failed");

        assert!(!m.is_tv_mode());
        assert!(!m.capabilities().is_tv);
        assert_eq!(m.ui_scale_factor(), 1.0);
    }

    #[test]
    fn test_dpad_key_handling() {
        let manager = ManagedTvModeManager(std::sync::Mutex::new(TvModeManager::tv()));
        let mut m = manager.0.lock().expect("lock failed");

        m.set_total_items(3);

        // Down should move focus
        assert!(m.handle_dpad_key(DpadDirection::Down));
        assert_eq!(m.focus_state().focused_index, Some(1));

        // Center should be handled but not move focus
        assert!(m.handle_dpad_key(DpadDirection::Center));
        assert_eq!(m.focus_state().focused_index, Some(1));

        // Back should be handled but not move focus
        assert!(m.handle_dpad_key(DpadDirection::Back));
        assert_eq!(m.focus_state().focused_index, Some(1));
    }

    #[test]
    fn test_key_code_handling() {
        assert_eq!(DpadDirection::from_key_code(19), Some(DpadDirection::Up));
        assert_eq!(DpadDirection::from_key_code(20), Some(DpadDirection::Down));
        assert_eq!(DpadDirection::from_key_code(21), Some(DpadDirection::Left));
        assert_eq!(DpadDirection::from_key_code(22), Some(DpadDirection::Right));
        assert_eq!(
            DpadDirection::from_key_code(23),
            Some(DpadDirection::Center)
        );
        assert_eq!(DpadDirection::from_key_code(4), Some(DpadDirection::Back));
        assert_eq!(DpadDirection::from_key_code(999), None);
    }
}
