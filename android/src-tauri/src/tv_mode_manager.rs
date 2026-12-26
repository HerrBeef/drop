use serde::{Deserialize, Serialize};

/// TV device capabilities detected at runtime.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TvCapabilities {
    /// Whether the device is an Android TV
    pub is_tv: bool,
    /// Whether Leanback feature is available
    pub supports_leanback: bool,
    /// Whether touch input is available
    pub supports_touch: bool,
    /// Whether the device has a D-pad / remote control
    pub has_dpad: bool,
    /// Screen size class for TV (e.g., "large", "xlarge")
    pub screen_size_class: String,
    /// Device model name
    pub device_model: String,
    /// Android API level
    pub sdk_int: i32,
}

impl TvCapabilities {
    /// Create capabilities for a non-TV device (testing/default).
    #[allow(dead_code)]
    pub fn non_tv() -> Self {
        Self {
            is_tv: false,
            supports_leanback: false,
            supports_touch: true,
            has_dpad: false,
            screen_size_class: "normal".into(),
            device_model: "Test Device".into(),
            sdk_int: 34,
        }
    }

    /// Create capabilities for an Android TV device (testing).
    #[allow(dead_code)]
    pub fn tv() -> Self {
        Self {
            is_tv: true,
            supports_leanback: true,
            supports_touch: false,
            has_dpad: true,
            screen_size_class: "xlarge".into(),
            device_model: "Android TV".into(),
            sdk_int: 34,
        }
    }

    /// Returns true if TV mode UI should be used.
    pub fn should_use_tv_ui(&self) -> bool {
        self.is_tv || self.supports_leanback
    }
}

/// D-pad navigation direction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DpadDirection {
    Up,
    Down,
    Left,
    Right,
    Center,
    Back,
}

impl DpadDirection {
    /// Parse from Android key code.
    pub fn from_key_code(code: i32) -> Option<Self> {
        match code {
            19 => Some(Self::Up),     // KEYCODE_DPAD_UP
            20 => Some(Self::Down),   // KEYCODE_DPAD_DOWN
            21 => Some(Self::Left),   // KEYCODE_DPAD_LEFT
            22 => Some(Self::Right),  // KEYCODE_DPAD_RIGHT
            23 => Some(Self::Center), // KEYCODE_DPAD_CENTER
            4 => Some(Self::Back),    // KEYCODE_BACK
            _ => None,
        }
    }

    /// Returns the Android key code for this direction.
    #[allow(dead_code)]
    pub fn key_code(&self) -> i32 {
        match self {
            Self::Up => 19,
            Self::Down => 20,
            Self::Left => 21,
            Self::Right => 22,
            Self::Center => 23,
            Self::Back => 4,
        }
    }
}

/// Focus state for D-pad navigation.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusState {
    /// ID of the currently focused element
    pub focused_element_id: Option<String>,
    /// Index of the focused item in a list/grid
    pub focused_index: Option<usize>,
    /// Total number of focusable items
    pub total_items: usize,
    /// Whether focus is currently visible
    pub focus_visible: bool,
}

impl FocusState {
    pub fn new() -> Self {
        Self {
            focused_element_id: None,
            focused_index: None,
            total_items: 0,
            focus_visible: false,
        }
    }

    /// Move focus in a direction. Returns true if focus changed.
    pub fn move_focus(&mut self, direction: DpadDirection) -> bool {
        if self.total_items == 0 {
            return false;
        }

        let current = self.focused_index.unwrap_or(0);
        let new_index = match direction {
            DpadDirection::Up | DpadDirection::Left => {
                if current == 0 {
                    self.total_items - 1 // Wrap around
                } else {
                    current - 1
                }
            }
            DpadDirection::Down | DpadDirection::Right => {
                if current >= self.total_items - 1 {
                    0 // Wrap around
                } else {
                    current + 1
                }
            }
            DpadDirection::Center | DpadDirection::Back => {
                return false; // These don't move focus
            }
        };

        if new_index != current {
            self.focused_index = Some(new_index);
            self.focus_visible = true;
            true
        } else {
            false
        }
    }

    /// Set focus to a specific index.
    pub fn set_focus(&mut self, index: usize) -> bool {
        if index < self.total_items {
            self.focused_index = Some(index);
            self.focus_visible = true;
            true
        } else {
            false
        }
    }

    /// Clear focus.
    pub fn clear_focus(&mut self) {
        self.focused_index = None;
        self.focused_element_id = None;
        self.focus_visible = false;
    }
}

/// Manages TV mode state and D-pad navigation.
#[derive(Debug, Default)]
pub struct TvModeManager {
    capabilities: TvCapabilities,
    tv_mode_enabled: bool,
    focus_state: FocusState,
}

impl TvModeManager {
    pub fn new(capabilities: TvCapabilities) -> Self {
        let tv_mode_enabled = capabilities.should_use_tv_ui();
        Self {
            capabilities,
            tv_mode_enabled,
            focus_state: FocusState::new(),
        }
    }

    /// Create a manager for a non-TV device (testing).
    #[allow(dead_code)]
    pub fn non_tv() -> Self {
        Self::new(TvCapabilities::non_tv())
    }

    /// Create a manager for an Android TV device (testing).
    #[allow(dead_code)]
    pub fn tv() -> Self {
        Self::new(TvCapabilities::tv())
    }

    /// Get the device capabilities.
    pub fn capabilities(&self) -> &TvCapabilities {
        &self.capabilities
    }

    /// Check if TV mode is enabled.
    pub fn is_tv_mode(&self) -> bool {
        self.tv_mode_enabled
    }

    /// Enable or disable TV mode.
    pub fn set_tv_mode(&mut self, enabled: bool) {
        self.tv_mode_enabled = enabled;
        if !enabled {
            self.focus_state.clear_focus();
        }
    }

    /// Get the current focus state.
    pub fn focus_state(&self) -> &FocusState {
        &self.focus_state
    }

    /// Get a mutable reference to the focus state.
    pub fn focus_state_mut(&mut self) -> &mut FocusState {
        &mut self.focus_state
    }

    /// Handle a D-pad key press. Returns true if the event was handled.
    pub fn handle_dpad_key(&mut self, direction: DpadDirection) -> bool {
        if !self.tv_mode_enabled {
            return false;
        }

        match direction {
            DpadDirection::Center => {
                // Center = select/confirm, handled by frontend
                true
            }
            DpadDirection::Back => {
                // Back = navigate back, handled by frontend
                true
            }
            _ => self.focus_state.move_focus(direction),
        }
    }

    /// Set the total number of focusable items.
    pub fn set_total_items(&mut self, count: usize) {
        self.focus_state.total_items = count;
        if count == 0 {
            self.focus_state.clear_focus();
        } else if self.focus_state.focused_index.is_none() {
            self.focus_state.set_focus(0);
        }
    }

    /// Get the recommended UI scale factor for TV (10-foot UI).
    pub fn ui_scale_factor(&self) -> f32 {
        if self.tv_mode_enabled {
            1.5 // 150% scale for 10-foot UI
        } else {
            1.0
        }
    }

    /// Get the recommended minimum touch target size for TV.
    pub fn min_focus_target_size_dp(&self) -> u32 {
        if self.tv_mode_enabled {
            48 // Larger targets for D-pad navigation
        } else {
            40
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_tv_capabilities_non_tv() {
        let caps = TvCapabilities::non_tv();
        assert!(!caps.is_tv);
        assert!(!caps.supports_leanback);
        assert!(caps.supports_touch);
        assert!(!caps.has_dpad);
        assert!(!caps.should_use_tv_ui());
    }

    #[test]
    fn test_tv_capabilities_tv() {
        let caps = TvCapabilities::tv();
        assert!(caps.is_tv);
        assert!(caps.supports_leanback);
        assert!(!caps.supports_touch);
        assert!(caps.has_dpad);
        assert!(caps.should_use_tv_ui());
    }

    #[test]
    fn test_tv_capabilities_serialization() {
        let caps = TvCapabilities::tv();
        let json = serde_json::to_string(&caps).expect("serialize");
        assert!(json.contains("\"isTv\":true"));
        assert!(json.contains("supportsLeanback"));
        assert!(json.contains("hasDpad"));
        assert!(json.contains("screenSizeClass"));

        let deserialized: TvCapabilities = serde_json::from_str(&json).expect("deserialize");
        assert!(deserialized.is_tv);
        assert!(deserialized.supports_leanback);
    }

    #[test]
    fn test_dpad_direction_from_key_code() {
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

    #[test]
    fn test_dpad_direction_key_code() {
        assert_eq!(DpadDirection::Up.key_code(), 19);
        assert_eq!(DpadDirection::Down.key_code(), 20);
        assert_eq!(DpadDirection::Left.key_code(), 21);
        assert_eq!(DpadDirection::Right.key_code(), 22);
        assert_eq!(DpadDirection::Center.key_code(), 23);
        assert_eq!(DpadDirection::Back.key_code(), 4);
    }

    #[test]
    fn test_dpad_direction_serialization() {
        let json = serde_json::to_string(&DpadDirection::Up).expect("serialize");
        assert!(json.contains("up"));

        let deserialized: DpadDirection = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized, DpadDirection::Up);
    }

    #[test]
    fn test_focus_state_new() {
        let state = FocusState::new();
        assert!(state.focused_element_id.is_none());
        assert!(state.focused_index.is_none());
        assert_eq!(state.total_items, 0);
        assert!(!state.focus_visible);
    }

    #[test]
    fn test_focus_state_move_focus() {
        let mut state = FocusState::new();
        state.total_items = 5;
        state.set_focus(0);

        // Move down
        assert!(state.move_focus(DpadDirection::Down));
        assert_eq!(state.focused_index, Some(1));

        // Move down again
        assert!(state.move_focus(DpadDirection::Down));
        assert_eq!(state.focused_index, Some(2));

        // Move up
        assert!(state.move_focus(DpadDirection::Up));
        assert_eq!(state.focused_index, Some(1));
    }

    #[test]
    fn test_focus_state_wrap_around() {
        let mut state = FocusState::new();
        state.total_items = 3;
        state.set_focus(0);

        // Move up from 0 should wrap to 2
        assert!(state.move_focus(DpadDirection::Up));
        assert_eq!(state.focused_index, Some(2));

        // Move down from 2 should wrap to 0
        assert!(state.move_focus(DpadDirection::Down));
        assert_eq!(state.focused_index, Some(0));
    }

    #[test]
    fn test_focus_state_center_back_no_move() {
        let mut state = FocusState::new();
        state.total_items = 3;
        state.set_focus(1);

        assert!(!state.move_focus(DpadDirection::Center));
        assert_eq!(state.focused_index, Some(1));

        assert!(!state.move_focus(DpadDirection::Back));
        assert_eq!(state.focused_index, Some(1));
    }

    #[test]
    fn test_focus_state_empty() {
        let mut state = FocusState::new();
        assert!(!state.move_focus(DpadDirection::Down));
    }

    #[test]
    fn test_focus_state_set_focus() {
        let mut state = FocusState::new();
        state.total_items = 5;

        assert!(state.set_focus(3));
        assert_eq!(state.focused_index, Some(3));
        assert!(state.focus_visible);

        assert!(!state.set_focus(10)); // Out of bounds
        assert_eq!(state.focused_index, Some(3)); // Unchanged
    }

    #[test]
    fn test_focus_state_clear() {
        let mut state = FocusState::new();
        state.total_items = 3;
        state.set_focus(1);
        state.focused_element_id = Some("item-1".into());

        state.clear_focus();
        assert!(state.focused_index.is_none());
        assert!(state.focused_element_id.is_none());
        assert!(!state.focus_visible);
    }

    #[test]
    fn test_focus_state_serialization() {
        let mut state = FocusState::new();
        state.total_items = 5;
        state.set_focus(2);
        state.focused_element_id = Some("game-123".into());

        let json = serde_json::to_string(&state).expect("serialize");
        assert!(json.contains("focusedElementId"));
        assert!(json.contains("focusedIndex"));
        assert!(json.contains("totalItems"));
        assert!(json.contains("focusVisible"));

        let deserialized: FocusState = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized.focused_index, Some(2));
        assert_eq!(deserialized.total_items, 5);
    }

    #[test]
    fn test_manager_non_tv() {
        let m = TvModeManager::non_tv();
        assert!(!m.is_tv_mode());
        assert!(!m.capabilities().is_tv);
        assert_eq!(m.ui_scale_factor(), 1.0);
        assert_eq!(m.min_focus_target_size_dp(), 40);
    }

    #[test]
    fn test_manager_tv() {
        let m = TvModeManager::tv();
        assert!(m.is_tv_mode());
        assert!(m.capabilities().is_tv);
        assert_eq!(m.ui_scale_factor(), 1.5);
        assert_eq!(m.min_focus_target_size_dp(), 48);
    }

    #[test]
    fn test_manager_set_tv_mode() {
        let mut m = TvModeManager::non_tv();
        assert!(!m.is_tv_mode());

        m.set_tv_mode(true);
        assert!(m.is_tv_mode());

        m.set_tv_mode(false);
        assert!(!m.is_tv_mode());
    }

    #[test]
    fn test_manager_handle_dpad_key_non_tv() {
        let mut m = TvModeManager::non_tv();
        // D-pad events should be ignored in non-TV mode
        assert!(!m.handle_dpad_key(DpadDirection::Down));
    }

    #[test]
    fn test_manager_handle_dpad_key_tv() {
        let mut m = TvModeManager::tv();
        m.set_total_items(5);

        // Navigation keys should move focus
        assert!(m.handle_dpad_key(DpadDirection::Down));
        assert_eq!(m.focus_state().focused_index, Some(1));

        // Center and Back are handled (return true) but don't move focus
        assert!(m.handle_dpad_key(DpadDirection::Center));
        assert!(m.handle_dpad_key(DpadDirection::Back));
    }

    #[test]
    fn test_manager_set_total_items() {
        let mut m = TvModeManager::tv();

        m.set_total_items(10);
        assert_eq!(m.focus_state().total_items, 10);
        // First item should be auto-focused
        assert_eq!(m.focus_state().focused_index, Some(0));

        m.set_total_items(0);
        assert_eq!(m.focus_state().total_items, 0);
        assert!(m.focus_state().focused_index.is_none());
    }

    #[test]
    fn test_manager_disable_tv_clears_focus() {
        let mut m = TvModeManager::tv();
        m.set_total_items(5);
        assert!(m.focus_state().focused_index.is_some());

        m.set_tv_mode(false);
        assert!(m.focus_state().focused_index.is_none());
        assert!(!m.focus_state().focus_visible);
    }
}
