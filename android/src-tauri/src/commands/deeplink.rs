use tauri::State;

use crate::android::deep_link_handler::{
    DeepLinkIntentResult, get_intent_data_url, was_launched_from_deep_link,
};
use crate::deep_link_manager::{DeepLink, DeepLinkManager};

/// Managed deep link manager state.
pub struct ManagedDeepLinkManager(pub std::sync::Mutex<DeepLinkManager>);

/// Parse a deep link URL without adding it to the queue.
#[tauri::command]
pub fn deep_link_parse(url: String) -> DeepLink {
    DeepLink::parse(&url)
}

/// Register a deep link URL (called when app is opened via deep link).
/// Returns the parsed DeepLink and adds it to the pending queue.
#[tauri::command]
pub fn deep_link_register(
    manager: State<ManagedDeepLinkManager>,
    url: String,
) -> Result<DeepLink, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.push(&url))
}

/// Get the next pending deep link without removing it.
#[tauri::command]
pub fn deep_link_peek(manager: State<ManagedDeepLinkManager>) -> Result<Option<DeepLink>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.peek().cloned())
}

/// Pop and return the next pending deep link.
#[tauri::command]
pub fn deep_link_pop(manager: State<ManagedDeepLinkManager>) -> Result<Option<DeepLink>, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.pop())
}

/// List all pending deep links.
#[tauri::command]
pub fn deep_link_list(manager: State<ManagedDeepLinkManager>) -> Result<Vec<DeepLink>, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.list())
}

/// Get the count of pending deep links.
#[tauri::command]
pub fn deep_link_count(manager: State<ManagedDeepLinkManager>) -> Result<usize, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.count())
}

/// Check if there are any pending deep links.
#[tauri::command]
pub fn deep_link_has_pending(manager: State<ManagedDeepLinkManager>) -> Result<bool, String> {
    let m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.has_pending())
}

/// Clear all pending deep links. Returns the number cleared.
#[tauri::command]
pub fn deep_link_clear(manager: State<ManagedDeepLinkManager>) -> Result<usize, String> {
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(m.clear())
}

/// Get the frontend route for a deep link URL.
#[tauri::command]
pub fn deep_link_route(url: String) -> String {
    DeepLink::parse(&url).route()
}

/// Get the deep link URL from the current Android intent (if any).
/// On non-Android platforms, returns an error result.
#[tauri::command]
pub fn deep_link_get_intent_url() -> DeepLinkIntentResult {
    get_intent_data_url()
}

/// Check if the app was launched from a deep link intent.
#[tauri::command]
pub fn deep_link_was_launched_from_link() -> bool {
    was_launched_from_deep_link()
}

/// Register the current intent URL as a pending deep link.
/// Returns the parsed DeepLink if successful.
#[tauri::command]
pub fn deep_link_register_intent(
    manager: State<ManagedDeepLinkManager>,
) -> Result<Option<DeepLink>, String> {
    let result = get_intent_data_url();
    if !result.success || result.url.is_empty() {
        return Ok(None);
    }
    let mut m = manager
        .0
        .lock()
        .map_err(|e| format!("Failed to lock deep link manager: {e}"))?;
    Ok(Some(m.push(&result.url)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_command() {
        let link = deep_link_parse("headwater://game/123".into());
        assert_eq!(link, DeepLink::GameDetail { id: "123".into() });
    }

    #[test]
    fn test_parse_command_unknown() {
        let link = deep_link_parse("https://evil.com/phishing".into());
        assert!(matches!(link, DeepLink::Unknown { .. }));
    }

    #[test]
    fn test_route_command() {
        assert_eq!(
            deep_link_route("headwater://game/123/install".into()),
            "/library?game=123&action=install"
        );
        assert_eq!(deep_link_route("headwater://settings".into()), "/settings");
        assert_eq!(
            deep_link_route("headwater://downloads".into()),
            "/downloads"
        );
        assert_eq!(deep_link_route("headwater://library".into()), "/library");
    }

    #[test]
    fn test_route_command_app() {
        assert_eq!(
            deep_link_route("headwater://app/com.example".into()),
            "/apps?app=com.example"
        );
        assert_eq!(
            deep_link_route("headwater://app/com.example/install".into()),
            "/apps?app=com.example&action=install"
        );
    }

    #[test]
    fn test_route_command_server() {
        assert_eq!(
            deep_link_route("headwater://server/main/game/123".into()),
            "/library?server=main&game=123"
        );
    }

    #[test]
    fn test_manager_operations() {
        let manager = ManagedDeepLinkManager(std::sync::Mutex::new(DeepLinkManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        assert_eq!(m.count(), 0);
        assert!(!m.has_pending());

        let link = m.push("headwater://library");
        assert_eq!(link, DeepLink::Library);
        assert_eq!(m.count(), 1);
        assert!(m.has_pending());

        let peeked = m.peek().cloned();
        assert_eq!(peeked, Some(DeepLink::Library));
        assert_eq!(m.count(), 1); // peek doesn't remove

        let popped = m.pop();
        assert_eq!(popped, Some(DeepLink::Library));
        assert_eq!(m.count(), 0);
    }

    #[test]
    fn test_manager_clear() {
        let manager = ManagedDeepLinkManager(std::sync::Mutex::new(DeepLinkManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        m.push("headwater://game/1");
        m.push("headwater://game/2");
        m.push("headwater://settings");
        assert_eq!(m.count(), 3);

        let cleared = m.clear();
        assert_eq!(cleared, 3);
        assert_eq!(m.count(), 0);
    }

    #[test]
    fn test_manager_list() {
        let manager = ManagedDeepLinkManager(std::sync::Mutex::new(DeepLinkManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        m.push("headwater://settings");
        m.push("headwater://library");

        let list = m.list();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0], DeepLink::Settings);
        assert_eq!(list[1], DeepLink::Library);
    }

    #[test]
    fn test_manager_ignores_unknown() {
        let manager = ManagedDeepLinkManager(std::sync::Mutex::new(DeepLinkManager::new()));
        let mut m = manager.0.lock().expect("lock failed");

        let link = m.push("https://evil.com/phishing");
        assert!(matches!(link, DeepLink::Unknown { .. }));
        assert_eq!(m.count(), 0);

        let link2 = m.push("headwater://unknown/path");
        assert!(matches!(link2, DeepLink::Unknown { .. }));
        assert_eq!(m.count(), 0);
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_get_intent_url_non_android() {
        let result = deep_link_get_intent_url();
        assert!(!result.success);
        assert!(result.url.is_empty());
        assert!(result.error.is_some());
    }

    #[cfg(not(target_os = "android"))]
    #[test]
    fn test_was_launched_non_android() {
        assert!(!deep_link_was_launched_from_link());
    }
}
