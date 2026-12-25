use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};

/// Type alias for lifecycle callbacks.
type LifecycleCallback = Box<dyn Fn() + Send + Sync>;
type SharedCallback = Arc<Mutex<Option<LifecycleCallback>>>;

/// Application lifecycle state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LifecycleState {
    Foreground,
    Background,
    Terminated,
}

/// Lifecycle event that occurred.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LifecycleEvent {
    pub state: LifecycleState,
    pub timestamp: i64,
}

/// Handler for Android application lifecycle events.
///
/// On Android, this receives callbacks from the activity lifecycle:
/// - `onResume` → Foreground
/// - `onPause` → Background
/// - `onDestroy` → Terminated
pub struct LifecycleHandler {
    current_state: Arc<Mutex<LifecycleState>>,
    event_history: Arc<Mutex<Vec<LifecycleEvent>>>,
    max_history: usize,
    on_background: SharedCallback,
    on_foreground: SharedCallback,
}

impl Default for LifecycleHandler {
    fn default() -> Self {
        Self::new()
    }
}

impl LifecycleHandler {
    pub fn new() -> Self {
        Self {
            current_state: Arc::new(Mutex::new(LifecycleState::Foreground)),
            event_history: Arc::new(Mutex::new(Vec::new())),
            max_history: 100,
            on_background: Arc::new(Mutex::new(None)),
            on_foreground: Arc::new(Mutex::new(None)),
        }
    }

    /// Returns the current lifecycle state.
    pub fn current_state(&self) -> LifecycleState {
        *self.current_state.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Returns true if the app is in the foreground.
    pub fn is_foreground(&self) -> bool {
        self.current_state() == LifecycleState::Foreground
    }

    /// Transitions to a new lifecycle state.
    pub fn transition(&self, new_state: LifecycleState) {
        let old_state = {
            let mut current = self.current_state.lock().unwrap_or_else(|e| e.into_inner());
            let old = *current;
            *current = new_state;
            old
        };

        if old_state == new_state {
            return;
        }

        // Record the event
        {
            let mut history = self.event_history.lock().unwrap_or_else(|e| e.into_inner());
            history.push(LifecycleEvent {
                state: new_state,
                timestamp: current_timestamp(),
            });
            // Trim history if too long
            if history.len() > self.max_history {
                let excess = history.len() - self.max_history;
                history.drain(0..excess);
            }
        }

        // Fire callbacks
        match new_state {
            LifecycleState::Background | LifecycleState::Terminated => {
                if let Ok(guard) = self.on_background.lock()
                    && let Some(callback) = guard.as_ref()
                {
                    callback();
                }
            }
            LifecycleState::Foreground => {
                if old_state != LifecycleState::Foreground
                    && let Ok(guard) = self.on_foreground.lock()
                    && let Some(callback) = guard.as_ref()
                {
                    callback();
                }
            }
        }
    }

    /// Sets the callback to fire when the app goes to background.
    #[allow(dead_code)]
    pub fn set_on_background<F>(&self, callback: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        if let Ok(mut guard) = self.on_background.lock() {
            *guard = Some(Box::new(callback));
        }
    }

    /// Sets the callback to fire when the app returns to foreground.
    #[allow(dead_code)]
    pub fn set_on_foreground<F>(&self, callback: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        if let Ok(mut guard) = self.on_foreground.lock() {
            *guard = Some(Box::new(callback));
        }
    }

    /// Returns the event history.
    #[allow(dead_code)]
    pub fn event_history(&self) -> Vec<LifecycleEvent> {
        self.event_history
            .lock()
            .map(|h| h.clone())
            .unwrap_or_default()
    }

    /// Simulates the app going to background (e.g., user presses home).
    #[allow(dead_code)]
    pub fn simulate_background(&self) {
        self.transition(LifecycleState::Background);
    }

    /// Simulates the app returning to foreground.
    #[allow(dead_code)]
    pub fn simulate_foreground(&self) {
        self.transition(LifecycleState::Foreground);
    }

    /// Simulates the app being terminated.
    #[allow(dead_code)]
    pub fn simulate_terminate(&self) {
        self.transition(LifecycleState::Terminated);
    }
}

/// Returns the current Unix timestamp in milliseconds.
fn current_timestamp() -> i64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn test_initial_state() {
        let handler = LifecycleHandler::new();
        assert_eq!(handler.current_state(), LifecycleState::Foreground);
        assert!(handler.is_foreground());
    }

    #[test]
    fn test_transition_to_background() {
        let handler = LifecycleHandler::new();
        handler.transition(LifecycleState::Background);
        assert_eq!(handler.current_state(), LifecycleState::Background);
        assert!(!handler.is_foreground());
    }

    #[test]
    fn test_transition_to_foreground() {
        let handler = LifecycleHandler::new();
        handler.transition(LifecycleState::Background);
        handler.transition(LifecycleState::Foreground);
        assert_eq!(handler.current_state(), LifecycleState::Foreground);
        assert!(handler.is_foreground());
    }

    #[test]
    fn test_same_state_no_event() {
        let handler = LifecycleHandler::new();
        handler.transition(LifecycleState::Foreground);
        assert_eq!(handler.event_history().len(), 0);
    }

    #[test]
    fn test_event_history() {
        let handler = LifecycleHandler::new();
        handler.transition(LifecycleState::Background);
        handler.transition(LifecycleState::Foreground);
        handler.transition(LifecycleState::Background);

        let history = handler.event_history();
        assert_eq!(history.len(), 3);
        assert_eq!(history[0].state, LifecycleState::Background);
        assert_eq!(history[1].state, LifecycleState::Foreground);
        assert_eq!(history[2].state, LifecycleState::Background);
    }

    #[test]
    fn test_on_background_callback() {
        let handler = LifecycleHandler::new();
        let counter = Arc::new(AtomicUsize::new(0));
        let counter_clone = counter.clone();

        handler.set_on_background(move || {
            counter_clone.fetch_add(1, Ordering::SeqCst);
        });

        handler.transition(LifecycleState::Background);
        assert_eq!(counter.load(Ordering::SeqCst), 1);

        handler.transition(LifecycleState::Foreground);
        handler.transition(LifecycleState::Background);
        assert_eq!(counter.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn test_on_foreground_callback() {
        let handler = LifecycleHandler::new();
        let counter = Arc::new(AtomicUsize::new(0));
        let counter_clone = counter.clone();

        handler.set_on_foreground(move || {
            counter_clone.fetch_add(1, Ordering::SeqCst);
        });

        // First transition to foreground from initial state shouldn't fire
        handler.transition(LifecycleState::Foreground);
        assert_eq!(counter.load(Ordering::SeqCst), 0);

        handler.transition(LifecycleState::Background);
        handler.transition(LifecycleState::Foreground);
        assert_eq!(counter.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn test_simulate_methods() {
        let handler = LifecycleHandler::new();

        handler.simulate_background();
        assert_eq!(handler.current_state(), LifecycleState::Background);

        handler.simulate_foreground();
        assert_eq!(handler.current_state(), LifecycleState::Foreground);

        handler.simulate_terminate();
        assert_eq!(handler.current_state(), LifecycleState::Terminated);
    }

    #[test]
    fn test_terminate_fires_background_callback() {
        let handler = LifecycleHandler::new();
        let counter = Arc::new(AtomicUsize::new(0));
        let counter_clone = counter.clone();

        handler.set_on_background(move || {
            counter_clone.fetch_add(1, Ordering::SeqCst);
        });

        handler.simulate_terminate();
        assert_eq!(counter.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn test_lifecycle_state_serialization() {
        assert_eq!(
            serde_json::to_string(&LifecycleState::Foreground).unwrap(),
            "\"foreground\""
        );
        assert_eq!(
            serde_json::to_string(&LifecycleState::Background).unwrap(),
            "\"background\""
        );
        assert_eq!(
            serde_json::to_string(&LifecycleState::Terminated).unwrap(),
            "\"terminated\""
        );
    }

    #[test]
    fn test_lifecycle_event_serialization() {
        let event = LifecycleEvent {
            state: LifecycleState::Background,
            timestamp: 1735689600000,
        };

        let json = serde_json::to_string(&event).expect("Failed to serialize");
        assert!(json.contains("\"state\":\"background\""));
        assert!(json.contains("timestamp"));

        let deserialized: LifecycleEvent =
            serde_json::from_str(&json).expect("Failed to deserialize");
        assert_eq!(deserialized.state, LifecycleState::Background);
    }

    #[test]
    fn test_history_max_limit() {
        let handler = LifecycleHandler::new();

        // Generate more events than max_history (100)
        for _ in 0..150 {
            handler.transition(LifecycleState::Background);
            handler.transition(LifecycleState::Foreground);
        }

        let history = handler.event_history();
        assert!(history.len() <= 100);
    }
}
