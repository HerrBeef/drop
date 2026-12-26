use serde::{Deserialize, Serialize};
use std::collections::VecDeque;

/// Maximum number of pending deep links to keep in the queue.
const MAX_PENDING_DEEP_LINKS: usize = 20;

/// Represents a parsed deep link URL.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum DeepLink {
    /// headwater://game/<id> — open game detail page
    GameDetail { id: String },
    /// headwater://game/<id>/install — trigger install flow
    GameInstall { id: String },
    /// headwater://app/<id> — open app detail page
    AppDetail { id: String },
    /// headwater://app/<id>/install — trigger install flow for app
    AppInstall { id: String },
    /// headwater://settings — open settings page
    Settings,
    /// headwater://downloads — open downloads page
    Downloads,
    /// headwater://library — open library page
    Library,
    /// headwater://server/<alias>/game/<id> — deep link to specific server
    ServerGame { alias: String, id: String },
    /// headwater://server/<alias>/app/<id> — deep link to specific server app
    ServerApp { alias: String, id: String },
    /// Unrecognized deep link format
    Unknown { raw: String },
}

impl DeepLink {
    /// Parse a deep link URL string into a DeepLink enum.
    ///
    /// Supports the following formats:
    /// - headwater://game/<id>
    /// - headwater://game/<id>/install
    /// - headwater://app/<id>
    /// - headwater://app/<id>/install
    /// - headwater://settings
    /// - headwater://downloads
    /// - headwater://library
    /// - headwater://server/<alias>/game/<id>
    /// - headwater://server/<alias>/app/<id>
    pub fn parse(url: &str) -> Self {
        let url = url.trim();

        // Must start with headwater://
        let Some(rest) = url.strip_prefix("headwater://") else {
            return Self::Unknown {
                raw: url.to_string(),
            };
        };

        // Remove trailing slash and query params
        let rest = rest.split('?').next().unwrap_or(rest);
        let rest = rest.trim_end_matches('/');

        if rest.is_empty() {
            return Self::Unknown {
                raw: url.to_string(),
            };
        }

        let segments: Vec<&str> = rest.split('/').collect();

        match segments.as_slice() {
            ["settings"] => Self::Settings,
            ["downloads"] => Self::Downloads,
            ["library"] => Self::Library,
            ["game", id] => Self::GameDetail { id: id.to_string() },
            ["game", id, "install"] => Self::GameInstall { id: id.to_string() },
            ["app", id] => Self::AppDetail { id: id.to_string() },
            ["app", id, "install"] => Self::AppInstall { id: id.to_string() },
            ["server", alias, "game", id] => Self::ServerGame {
                alias: alias.to_string(),
                id: id.to_string(),
            },
            ["server", alias, "app", id] => Self::ServerApp {
                alias: alias.to_string(),
                id: id.to_string(),
            },
            _ => Self::Unknown {
                raw: url.to_string(),
            },
        }
    }

    /// Returns the route path for frontend navigation.
    pub fn route(&self) -> String {
        match self {
            Self::GameDetail { id } => format!("/library?game={id}"),
            Self::GameInstall { id } => format!("/library?game={id}&action=install"),
            Self::AppDetail { id } => format!("/apps?app={id}"),
            Self::AppInstall { id } => format!("/apps?app={id}&action=install"),
            Self::Settings => "/settings".to_string(),
            Self::Downloads => "/downloads".to_string(),
            Self::Library => "/library".to_string(),
            Self::ServerGame { alias, id } => {
                format!("/library?server={alias}&game={id}")
            }
            Self::ServerApp { alias, id } => format!("/apps?server={alias}&app={id}"),
            Self::Unknown { .. } => "/".to_string(),
        }
    }

    /// Returns true if this is a recognized deep link.
    pub fn is_known(&self) -> bool {
        !matches!(self, Self::Unknown { .. })
    }
}

/// Manages pending deep links and provides parsing utilities.
#[derive(Debug, Default)]
pub struct DeepLinkManager {
    pending: VecDeque<DeepLink>,
}

impl DeepLinkManager {
    pub fn new() -> Self {
        Self {
            pending: VecDeque::new(),
        }
    }

    /// Parse a URL and add it to the pending queue.
    /// Returns the parsed DeepLink.
    pub fn push(&mut self, url: &str) -> DeepLink {
        let link = DeepLink::parse(url);
        if link.is_known() {
            if self.pending.len() >= MAX_PENDING_DEEP_LINKS {
                self.pending.pop_front();
            }
            self.pending.push_back(link.clone());
        }
        link
    }

    /// Get the next pending deep link without removing it.
    pub fn peek(&self) -> Option<&DeepLink> {
        self.pending.front()
    }

    /// Pop the next pending deep link.
    pub fn pop(&mut self) -> Option<DeepLink> {
        self.pending.pop_front()
    }

    /// Get all pending deep links.
    pub fn list(&self) -> Vec<DeepLink> {
        self.pending.iter().cloned().collect()
    }

    /// Count of pending deep links.
    pub fn count(&self) -> usize {
        self.pending.len()
    }

    /// Clear all pending deep links.
    pub fn clear(&mut self) -> usize {
        let count = self.pending.len();
        self.pending.clear();
        count
    }

    /// Check if there are any pending deep links.
    pub fn has_pending(&self) -> bool {
        !self.pending.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_game_detail() {
        let link = DeepLink::parse("headwater://game/abc123");
        assert_eq!(
            link,
            DeepLink::GameDetail {
                id: "abc123".into()
            }
        );
        assert!(link.is_known());
    }

    #[test]
    fn test_parse_game_install() {
        let link = DeepLink::parse("headwater://game/abc123/install");
        assert_eq!(
            link,
            DeepLink::GameInstall {
                id: "abc123".into()
            }
        );
    }

    #[test]
    fn test_parse_app_detail() {
        let link = DeepLink::parse("headwater://app/com.example.app");
        assert_eq!(
            link,
            DeepLink::AppDetail {
                id: "com.example.app".into()
            }
        );
    }

    #[test]
    fn test_parse_app_install() {
        let link = DeepLink::parse("headwater://app/com.example.app/install");
        assert_eq!(
            link,
            DeepLink::AppInstall {
                id: "com.example.app".into()
            }
        );
    }

    #[test]
    fn test_parse_settings() {
        let link = DeepLink::parse("headwater://settings");
        assert_eq!(link, DeepLink::Settings);
    }

    #[test]
    fn test_parse_downloads() {
        let link = DeepLink::parse("headwater://downloads");
        assert_eq!(link, DeepLink::Downloads);
    }

    #[test]
    fn test_parse_library() {
        let link = DeepLink::parse("headwater://library");
        assert_eq!(link, DeepLink::Library);
    }

    #[test]
    fn test_parse_server_game() {
        let link = DeepLink::parse("headwater://server/main/game/abc123");
        assert_eq!(
            link,
            DeepLink::ServerGame {
                alias: "main".into(),
                id: "abc123".into()
            }
        );
    }

    #[test]
    fn test_parse_server_app() {
        let link = DeepLink::parse("headwater://server/main/app/com.example.app");
        assert_eq!(
            link,
            DeepLink::ServerApp {
                alias: "main".into(),
                id: "com.example.app".into()
            }
        );
    }

    #[test]
    fn test_parse_unknown_scheme() {
        let link = DeepLink::parse("https://example.com/game/123");
        assert!(matches!(link, DeepLink::Unknown { .. }));
        assert!(!link.is_known());
    }

    #[test]
    fn test_parse_unknown_path() {
        let link = DeepLink::parse("headwater://unknown/path");
        assert!(matches!(link, DeepLink::Unknown { .. }));
    }

    #[test]
    fn test_parse_empty() {
        let link = DeepLink::parse("headwater://");
        assert!(matches!(link, DeepLink::Unknown { .. }));
    }

    #[test]
    fn test_parse_with_trailing_slash() {
        let link = DeepLink::parse("headwater://game/abc123/");
        assert_eq!(
            link,
            DeepLink::GameDetail {
                id: "abc123".into()
            }
        );
    }

    #[test]
    fn test_parse_with_query_params() {
        let link = DeepLink::parse("headwater://game/abc123?ref=share");
        assert_eq!(
            link,
            DeepLink::GameDetail {
                id: "abc123".into()
            }
        );
    }

    #[test]
    fn test_route_game_detail() {
        let link = DeepLink::GameDetail {
            id: "abc123".into(),
        };
        assert_eq!(link.route(), "/library?game=abc123");
    }

    #[test]
    fn test_route_game_install() {
        let link = DeepLink::GameInstall {
            id: "abc123".into(),
        };
        assert_eq!(link.route(), "/library?game=abc123&action=install");
    }

    #[test]
    fn test_route_settings() {
        assert_eq!(DeepLink::Settings.route(), "/settings");
    }

    #[test]
    fn test_route_unknown() {
        let link = DeepLink::Unknown {
            raw: "headwater://bad".into(),
        };
        assert_eq!(link.route(), "/");
    }

    #[test]
    fn test_manager_push_and_pop() {
        let mut manager = DeepLinkManager::new();
        assert_eq!(manager.count(), 0);
        assert!(!manager.has_pending());

        manager.push("headwater://game/1");
        manager.push("headwater://settings");
        assert_eq!(manager.count(), 2);
        assert!(manager.has_pending());

        let first = manager.pop();
        assert_eq!(first, Some(DeepLink::GameDetail { id: "1".into() }));
        assert_eq!(manager.count(), 1);

        let second = manager.pop();
        assert_eq!(second, Some(DeepLink::Settings));
        assert_eq!(manager.count(), 0);
        assert!(!manager.has_pending());
    }

    #[test]
    fn test_manager_ignores_unknown() {
        let mut manager = DeepLinkManager::new();
        manager.push("https://evil.com/phishing");
        manager.push("headwater://unknown");
        assert_eq!(manager.count(), 0);
    }

    #[test]
    fn test_manager_peek() {
        let mut manager = DeepLinkManager::new();
        manager.push("headwater://library");
        assert_eq!(manager.peek(), Some(&DeepLink::Library));
        assert_eq!(manager.count(), 1); // peek doesn't remove
    }

    #[test]
    fn test_manager_clear() {
        let mut manager = DeepLinkManager::new();
        manager.push("headwater://game/1");
        manager.push("headwater://game/2");
        manager.push("headwater://settings");
        assert_eq!(manager.count(), 3);

        let cleared = manager.clear();
        assert_eq!(cleared, 3);
        assert_eq!(manager.count(), 0);
    }

    #[test]
    fn test_manager_list() {
        let mut manager = DeepLinkManager::new();
        manager.push("headwater://game/1");
        manager.push("headwater://downloads");

        let list = manager.list();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0], DeepLink::GameDetail { id: "1".into() });
        assert_eq!(list[1], DeepLink::Downloads);
    }

    #[test]
    fn test_manager_max_queue_size() {
        let mut manager = DeepLinkManager::new();
        for i in 0..30 {
            manager.push(&format!("headwater://game/{i}"));
        }
        assert_eq!(manager.count(), MAX_PENDING_DEEP_LINKS);
        // Oldest should have been evicted
        let list = manager.list();
        assert_eq!(
            list[0],
            DeepLink::GameDetail {
                id: (30 - MAX_PENDING_DEEP_LINKS).to_string()
            }
        );
    }

    #[test]
    fn test_deep_link_serialization() {
        let link = DeepLink::GameInstall {
            id: "test123".into(),
        };
        let json = serde_json::to_string(&link).expect("serialize");
        assert!(json.contains("gameInstall"));
        assert!(json.contains("test123"));

        let deserialized: DeepLink = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(deserialized, link);
    }

    #[test]
    fn test_route_server_game() {
        let link = DeepLink::ServerGame {
            alias: "main".into(),
            id: "abc".into(),
        };
        assert_eq!(link.route(), "/library?server=main&game=abc");
    }

    #[test]
    fn test_route_app_detail() {
        let link = DeepLink::AppDetail {
            id: "com.example".into(),
        };
        assert_eq!(link.route(), "/apps?app=com.example");
    }
}
