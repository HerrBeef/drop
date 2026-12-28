use log::{debug, warn};
use serde::Deserialize;

use crate::cloud_saves_script::{ScriptContext, ScriptResult};

/// A Ludusavi manifest entry (simplified format).
#[derive(Debug, Clone, Deserialize)]
pub struct LudusaviManifest {
    /// Game name
    pub name: String,
    /// File/directory patterns with placeholders
    #[serde(default)]
    pub files: Vec<String>,
    /// Registry keys (Windows only, ignored on other platforms)
    #[serde(default)]
    #[allow(dead_code)]
    pub registry: Vec<String>,
}

/// Convert a Ludusavi placeholder path to an absolute path pattern.
///
/// Supports common placeholders:
/// - `<home>` — user home directory
/// - `<xdgData>` — XDG data directory
/// - `<xdgConfig>` — XDG config directory
/// - `<winAppData>` — Windows AppData (maps to XDG config on Linux)
/// - `<winLocalAppData>` — Windows LocalAppData (maps to XDG data on Linux)
/// - `<winDocuments>` — Documents folder
/// - `<game>` — game name (sanitized)
/// - `<root>` — game installation directory
/// - `<base>` — shorthand for `<root>/<game>`
/// - `<storeUserId>` — replaced with `*` (wildcard)
/// - `<osUserName>` — OS username
pub fn resolve_ludusavi_path(pattern: &str, context: &ScriptContext) -> Result<String, String> {
    let mut path = pattern.to_owned();

    // <home>
    if path.contains("<home>") {
        let home = dirs::home_dir()
            .ok_or_else(|| "Home directory not found".to_owned())?
            .to_string_lossy()
            .to_string();
        path = path.replace("<home>", &home);
    }

    // <xdgData>
    if path.contains("<xdgData>") {
        let data = dirs::data_dir()
            .ok_or_else(|| "XDG data directory not found".to_owned())?
            .to_string_lossy()
            .to_string();
        path = path.replace("<xdgData>", &data);
    }

    // <xdgConfig>
    if path.contains("<xdgConfig>") {
        let config = dirs::config_dir()
            .ok_or_else(|| "XDG config directory not found".to_owned())?
            .to_string_lossy()
            .to_string();
        path = path.replace("<xdgConfig>", &config);
    }

    // <winAppData> — maps to config dir on Linux, APPDATA on Windows
    if path.contains("<winAppData>") {
        #[cfg(target_os = "windows")]
        let appdata = std::env::var("APPDATA").unwrap_or_default();
        #[cfg(not(target_os = "windows"))]
        let appdata = dirs::config_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        path = path.replace("<winAppData>", &appdata);
    }

    // <winLocalAppData> — maps to data dir on Linux, LOCALAPPDATA on Windows
    if path.contains("<winLocalAppData>") {
        #[cfg(target_os = "windows")]
        let local_appdata = std::env::var("LOCALAPPDATA").unwrap_or_default();
        #[cfg(not(target_os = "windows"))]
        let local_appdata = dirs::data_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        path = path.replace("<winLocalAppData>", &local_appdata);
    }

    // <winDocuments>
    if path.contains("<winDocuments>") {
        let documents = dirs::document_dir()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_else(|| {
                dirs::home_dir()
                    .map(|h| h.join("Documents").to_string_lossy().to_string())
                    .unwrap_or_default()
            });
        path = path.replace("<winDocuments>", &documents);
    }

    // <game> — sanitized game name
    if path.contains("<game>") {
        let sanitized = sanitize_filename(&context.game_name);
        path = path.replace("<game>", &sanitized);
    }

    // <root> — game installation directory
    if path.contains("<root>") {
        let root = context
            .game_dir
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        path = path.replace("<root>", &root);
    }

    // <base> — shorthand for <root>/<game>
    if path.contains("<base>") {
        let base = match &context.game_dir {
            Some(dir) => {
                let sanitized = sanitize_filename(&context.game_name);
                dir.join(&sanitized).to_string_lossy().to_string()
            }
            None => sanitize_filename(&context.game_name),
        };
        path = path.replace("<base>", &base);
    }

    // <storeUserId> — wildcard (unknown user ID)
    path = path.replace("<storeUserId>", "*");

    // <osUserName>
    if path.contains("<osUserName>") {
        let username = whoami::username();
        path = path.replace("<osUserName>", &username);
    }

    // <skip> — should be filtered out
    if path.contains("<skip>") {
        return Err("Path contains <skip> placeholder".to_owned());
    }

    Ok(path)
}

/// Sanitize a game name for use in file paths.
fn sanitize_filename(name: &str) -> String {
    name.chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c => c,
        })
        .collect()
}

/// Parse a Ludusavi manifest YAML string.
pub fn parse_manifest(yaml: &str) -> Result<LudusaviManifest, String> {
    serde_yaml_ng::from_str(yaml).map_err(|e| format!("Failed to parse manifest: {e}"))
}

/// Detect save files from a Ludusavi manifest.
///
/// Parses the manifest, resolves placeholder paths, and glob-searches
/// for matching files.
pub fn detect_from_manifest(yaml: &str, context: &ScriptContext) -> Result<ScriptResult, String> {
    let manifest = parse_manifest(yaml)?;
    let mut paths = Vec::new();
    let mut warnings = Vec::new();

    debug!(
        "Processing Ludusavi manifest for '{}' with {} file patterns",
        manifest.name,
        manifest.files.len()
    );

    for pattern in &manifest.files {
        match resolve_ludusavi_path(pattern, context) {
            Ok(resolved) => {
                debug!("Resolved pattern: {pattern} -> {resolved}");
                match glob_search(&resolved) {
                    Ok(found) => {
                        debug!("Found {} files for pattern: {resolved}", found.len());
                        paths.extend(found);
                    }
                    Err(e) => {
                        warn!("Glob search failed for '{resolved}': {e}");
                        warnings.push(format!("Pattern '{pattern}': {e}"));
                    }
                }
            }
            Err(e) => {
                warn!("Failed to resolve pattern '{pattern}': {e}");
                warnings.push(format!("Pattern '{pattern}': {e}"));
            }
        }
    }

    // Deduplicate
    paths.sort();
    paths.dedup();

    Ok(ScriptResult {
        paths,
        fuel_consumed: 0,
        warnings,
    })
}

/// Simple glob search for manifest patterns.
fn glob_search(pattern: &str) -> Result<Vec<String>, String> {
    let mut results = Vec::new();

    let entries =
        glob::glob(pattern).map_err(|e| format!("Invalid glob pattern '{pattern}': {e}"))?;

    for entry in entries {
        match entry {
            Ok(path) => {
                results.push(path.to_string_lossy().to_string());
            }
            Err(e) => {
                warn!("Glob entry error: {e}");
            }
        }

        if results.len() > 10_000 {
            return Err("Too many results (max 10000)".to_owned());
        }
    }

    Ok(results)
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    fn test_context() -> ScriptContext {
        ScriptContext {
            game_id: "test-game".to_owned(),
            game_name: "Test Game".to_owned(),
            game_dir: Some(PathBuf::from("/tmp/test-game")),
        }
    }

    #[test]
    fn test_parse_simple_manifest() {
        let yaml = r#"
name: Test Game
files:
  - "<home>/.config/testgame/saves/*"
  - "<xdgData>/testgame/*.sav"
"#;
        let manifest = parse_manifest(yaml).expect("Failed to parse");
        assert_eq!(manifest.name, "Test Game");
        assert_eq!(manifest.files.len(), 2);
    }

    #[test]
    fn test_parse_empty_files() {
        let yaml = r#"
name: Empty Game
"#;
        let manifest = parse_manifest(yaml).expect("Failed to parse");
        assert_eq!(manifest.name, "Empty Game");
        assert!(manifest.files.is_empty());
    }

    #[test]
    fn test_resolve_home_placeholder() {
        let result = resolve_ludusavi_path("<home>/.config/game/*", &test_context());
        assert!(result.is_ok());
        let path = result.unwrap();
        assert!(!path.contains("<home>"));
        assert!(path.contains(".config/game"));
    }

    #[test]
    fn test_resolve_xdg_placeholders() {
        let result = resolve_ludusavi_path("<xdgData>/game/saves/*", &test_context());
        assert!(result.is_ok());
        let path = result.unwrap();
        assert!(!path.contains("<xdgData>"));

        let result = resolve_ludusavi_path("<xdgConfig>/game/*", &test_context());
        assert!(result.is_ok());
        let path = result.unwrap();
        assert!(!path.contains("<xdgConfig>"));
    }

    #[test]
    fn test_resolve_game_placeholder() {
        let result = resolve_ludusavi_path("<home>/saves/<game>/*", &test_context());
        assert!(result.is_ok());
        let path = result.unwrap();
        assert!(!path.contains("<game>"));
        assert!(path.contains("Test_Game") || path.contains("Test Game"));
    }

    #[test]
    fn test_resolve_store_user_id_wildcard() {
        let result = resolve_ludusavi_path("<home>/games/<storeUserId>/save.dat", &test_context());
        assert!(result.is_ok());
        let path = result.unwrap();
        assert!(path.contains('*'));
        assert!(!path.contains("<storeUserId>"));
    }

    #[test]
    fn test_resolve_skip_blocked() {
        let result = resolve_ludusavi_path("<skip>/some/path", &test_context());
        assert!(result.is_err());
    }

    #[test]
    fn test_sanitize_filename() {
        assert_eq!(sanitize_filename("Test/Game"), "Test_Game");
        assert_eq!(sanitize_filename("Game: The Sequel"), "Game_ The Sequel");
        assert_eq!(sanitize_filename("Normal Name"), "Normal Name");
    }

    #[test]
    fn test_detect_from_manifest() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"test data").expect("Failed to write");

        let yaml = format!(
            r#"
name: Test Game
files:
  - "{}/*.sav"
"#,
            temp_dir.path().display()
        );

        let result = detect_from_manifest(&yaml, &test_context()).expect("Detect failed");
        assert!(!result.paths.is_empty());
    }

    #[test]
    fn test_detect_empty_manifest() {
        let yaml = r#"
name: Empty Game
files: []
"#;
        let result = detect_from_manifest(yaml, &test_context()).expect("Detect failed");
        assert!(result.paths.is_empty());
    }

    #[test]
    fn test_detect_invalid_yaml() {
        let result = detect_from_manifest("not: valid: yaml: [", &test_context());
        assert!(result.is_err());
    }
}
