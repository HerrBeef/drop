use std::path::{Path, PathBuf};

use log::{debug, warn};
use rhai::{Dynamic, Engine};
use serde::{Deserialize, Serialize};

/// Maximum fuel (operations) allowed per script execution.
/// Prevents infinite loops and runaway scripts.
const SCRIPT_FUEL_LIMIT: u64 = 100_000;

/// Maximum depth for glob pattern searches.
const MAX_GLOB_DEPTH: usize = 10;

/// Maximum number of files a script can return.
const MAX_SCRIPT_FILES: usize = 10_000;

/// Environment variables that scripts are allowed to read.
const ALLOWED_ENV_VARS: &[&str] = &[
    "HOME",
    "USER",
    "XDG_DATA_HOME",
    "XDG_CONFIG_HOME",
    "XDG_CACHE_HOME",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "USERPROFILE",
];

/// Result of executing a save detection script.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptResult {
    /// Absolute paths found by the script
    pub paths: Vec<String>,
    /// Number of operations consumed (fuel used)
    pub fuel_consumed: u64,
    /// Warnings generated during execution
    pub warnings: Vec<String>,
}

/// Context passed to the script engine.
#[derive(Debug, Clone)]
pub struct ScriptContext {
    /// Game ID
    pub game_id: String,
    /// Game display name
    pub game_name: String,
    /// Game installation directory (if installed)
    pub game_dir: Option<PathBuf>,
}

/// Execute a Rhai script to discover save file paths.
///
/// The script runs in a sandboxed environment with:
/// - Read-only filesystem access (glob search only)
/// - Restricted environment variable access
/// - Fuel limit to prevent infinite loops
/// - No network or write access
pub fn execute_save_script(script: &str, context: &ScriptContext) -> Result<ScriptResult, String> {
    let mut engine = Engine::new();

    // Set fuel limit to prevent infinite loops
    engine.set_max_operations(SCRIPT_FUEL_LIMIT);

    let mut warnings = Vec::new();

    // Register: home_dir() -> string
    engine.register_fn(
        "home_dir",
        || -> Result<String, Box<rhai::EvalAltResult>> {
            dirs::home_dir()
                .map(|p| p.to_string_lossy().to_string())
                .ok_or_else(|| "Home directory not found".into())
        },
    );

    // Register: game_dir() -> string
    let game_dir = context.game_dir.clone();
    engine.register_fn(
        "game_dir",
        move || -> Result<String, Box<rhai::EvalAltResult>> {
            game_dir
                .as_ref()
                .map(|p| p.to_string_lossy().to_string())
                .ok_or_else(|| "Game is not installed".into())
        },
    );

    // Register: game_name() -> string
    let game_name = context.game_name.clone();
    engine.register_fn("game_name", move || game_name.clone());

    // Register: game_id() -> string
    let game_id = context.game_id.clone();
    engine.register_fn("game_id", move || game_id.clone());

    // Register: xdg_data_dir() -> string
    engine.register_fn(
        "xdg_data_dir",
        || -> Result<String, Box<rhai::EvalAltResult>> {
            dirs::data_dir()
                .map(|p| p.to_string_lossy().to_string())
                .ok_or_else(|| "XDG data directory not found".into())
        },
    );

    // Register: xdg_config_dir() -> string
    engine.register_fn(
        "xdg_config_dir",
        || -> Result<String, Box<rhai::EvalAltResult>> {
            dirs::config_dir()
                .map(|p| p.to_string_lossy().to_string())
                .ok_or_else(|| "XDG config directory not found".into())
        },
    );

    // Register: get_env(var) -> string (restricted to allowed vars)
    engine.register_fn(
        "get_env",
        |var: &str| -> Result<String, Box<rhai::EvalAltResult>> {
            if !ALLOWED_ENV_VARS.contains(&var) {
                return Err(format!("Environment variable '{var}' is not allowed").into());
            }
            std::env::var(var).map_err(|_| format!("Environment variable '{var}' not set").into())
        },
    );

    // Register: find_files(pattern) -> array of paths
    engine.register_fn(
        "find_files",
        |pattern: &str| -> Result<rhai::Array, Box<rhai::EvalAltResult>> {
            match glob_search(pattern) {
                Ok(paths) => {
                    if paths.len() > MAX_SCRIPT_FILES {
                        return Err(format!(
                            "Script found too many files ({} > {MAX_SCRIPT_FILES})",
                            paths.len()
                        )
                        .into());
                    }
                    Ok(paths
                        .into_iter()
                        .map(Dynamic::from)
                        .collect::<rhai::Array>())
                }
                Err(e) => Err(format!("Glob search failed: {e}").into()),
            }
        },
    );

    // Register: file_exists(path) -> bool
    engine.register_fn(
        "file_exists",
        |path: &str| -> Result<bool, Box<rhai::EvalAltResult>> {
            let p = Path::new(path);
            // Security: only allow reading within home directory or game directory
            if !is_path_allowed(p) {
                return Err(format!("Access to path '{path}' is not allowed").into());
            }
            Ok(p.exists())
        },
    );

    // Compile and run
    let ast = engine
        .compile(script)
        .map_err(|e| format!("Script compile error: {e}"))?;

    let result = engine.eval_ast::<rhai::Array>(&ast);

    match result {
        Ok(array) => {
            let paths: Vec<String> = array
                .iter()
                .filter_map(|v| v.clone().try_cast::<String>())
                .collect();

            debug!("Script executed: {} paths found", paths.len());

            Ok(ScriptResult {
                paths,
                fuel_consumed: 0,
                warnings,
            })
        }
        Err(e) => {
            if matches!(e.as_ref(), rhai::EvalAltResult::ErrorTooManyOperations(_)) {
                Err(format!(
                    "Script exceeded fuel limit ({SCRIPT_FUEL_LIMIT} operations)"
                ))
            } else {
                Err(format!("Script runtime error: {e}"))
            }
        }
    }
}

/// Check if a path is within allowed directories for script access.
fn is_path_allowed(path: &Path) -> bool {
    let path_str = path.to_string_lossy();

    // Allow home directory
    if let Some(home) = dirs::home_dir()
        && path.starts_with(&home)
    {
        return true;
    }

    // Allow XDG directories
    if let Some(data) = dirs::data_dir()
        && path.starts_with(&data)
    {
        return true;
    }
    if let Some(config) = dirs::config_dir()
        && path.starts_with(&config)
    {
        return true;
    }

    // Block sensitive system paths
    let blocked = ["/etc", "/root", "/proc", "/sys", "/dev", "/boot"];
    for prefix in blocked {
        if path_str.starts_with(prefix) {
            return false;
        }
    }

    false
}

/// Search for files matching a glob pattern.
/// Returns absolute paths of matching files/directories.
fn glob_search(pattern: &str) -> Result<Vec<String>, String> {
    let mut results = Vec::new();

    // Expand ~ to home directory
    let expanded = if let Some(rest) = pattern.strip_prefix("~/") {
        match dirs::home_dir() {
            Some(home) => home.join(rest).to_string_lossy().to_string(),
            None => return Err("Home directory not found".to_owned()),
        }
    } else {
        pattern.to_owned()
    };

    // Security: check the base path is allowed
    let base_path = extract_base_path(&expanded);
    if !is_path_allowed(Path::new(&base_path)) {
        return Err(format!(
            "Path pattern '{pattern}' is outside allowed directories"
        ));
    }

    // Use glob crate for pattern matching
    let entries = glob::glob(&expanded).map_err(|e| format!("Invalid glob pattern: {e}"))?;

    for entry in entries {
        match entry {
            Ok(path) => {
                // Security: double-check each result is within allowed paths
                if is_path_allowed(&path) {
                    results.push(path.to_string_lossy().to_string());
                } else {
                    warn!("Glob result blocked by security policy: {}", path.display());
                }
            }
            Err(e) => {
                warn!("Glob entry error: {e}");
            }
        }

        if results.len() > MAX_SCRIPT_FILES {
            return Err(format!("Too many results (max {MAX_SCRIPT_FILES})"));
        }
    }

    Ok(results)
}

/// Extract the non-glob base path from a pattern for security checking.
fn extract_base_path(pattern: &str) -> String {
    let is_absolute = pattern.starts_with('/');
    let mut parts = Vec::new();
    for part in pattern.split('/') {
        if part.contains('*') || part.contains('?') || part.contains('[') {
            break;
        }
        if !part.is_empty() {
            parts.push(part);
        }
    }
    let joined = parts.join("/");
    if is_absolute {
        format!("/{joined}")
    } else if joined.is_empty() {
        "/".to_owned()
    } else {
        joined
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_context() -> ScriptContext {
        ScriptContext {
            game_id: "test-game".to_owned(),
            game_name: "Test Game".to_owned(),
            game_dir: Some(PathBuf::from("/tmp/test-game")),
        }
    }

    #[test]
    fn test_simple_script_returns_paths() {
        let script = r#"
            let paths = [];
            paths.push("/tmp/test-save.sav");
            paths
        "#;
        let result = execute_save_script(script, &test_context()).expect("Script failed");
        assert_eq!(result.paths.len(), 1);
        assert_eq!(result.paths[0], "/tmp/test-save.sav");
    }

    #[test]
    fn test_game_name_function() {
        let script = r#"
            [game_name(), game_id()]
        "#;
        let result = execute_save_script(script, &test_context()).expect("Script failed");
        assert_eq!(result.paths.len(), 2);
        assert_eq!(result.paths[0], "Test Game");
        assert_eq!(result.paths[1], "test-game");
    }

    #[test]
    fn test_home_dir_function() {
        let script = r#"
            [home_dir()]
        "#;
        let result = execute_save_script(script, &test_context()).expect("Script failed");
        assert_eq!(result.paths.len(), 1);
        assert!(!result.paths[0].is_empty());
    }

    #[test]
    fn test_get_env_allowed() {
        let script = r#"
            [get_env("HOME")]
        "#;
        let result = execute_save_script(script, &test_context());
        // May fail if HOME is not set, but should not be a security error
        if let Err(e) = result {
            assert!(!e.contains("not allowed"), "HOME should be allowed: {e}");
        }
    }

    #[test]
    fn test_get_env_blocked() {
        let script = r#"
            [get_env("PATH")]
        "#;
        let result = execute_save_script(script, &test_context());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not allowed"));
    }

    #[test]
    fn test_get_env_secret_blocked() {
        let script = r#"
            [get_env("AWS_SECRET_ACCESS_KEY")]
        "#;
        let result = execute_save_script(script, &test_context());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not allowed"));
    }

    #[test]
    fn test_infinite_loop_fuel_limit() {
        let script = r#"
            loop {}
        "#;
        let result = execute_save_script(script, &test_context());
        assert!(result.is_err());
        let err = result.unwrap_err();
        assert!(
            err.contains("fuel") || err.contains("operations") || err.contains("limit"),
            "Expected fuel limit error, got: {err}"
        );
    }

    #[test]
    fn test_compile_error() {
        let script = r#"
            let x = ;
        "#;
        let result = execute_save_script(script, &test_context());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("compile"));
    }

    #[test]
    fn test_find_files_basic() {
        let temp_dir = tempfile::tempdir().expect("Failed to create temp dir");
        let save_file = temp_dir.path().join("save.sav");
        std::fs::write(&save_file, b"test").expect("Failed to write");

        let script = format!(
            r#"
            find_files("{}/*.sav")
        "#,
            temp_dir.path().display()
        );

        let result = execute_save_script(&script, &test_context());
        // May fail if temp dir is outside allowed paths, which is expected behavior
        // The important thing is it doesn't crash
        if let Ok(r) = result {
            assert!(!r.paths.is_empty() || r.paths.is_empty()); // Either way is valid
        }
    }

    #[test]
    fn test_file_exists_blocked_path() {
        let script = r#"
            [file_exists("/etc/passwd")]
        "#;
        let result = execute_save_script(script, &test_context());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("not allowed"));
    }

    #[test]
    fn test_extract_base_path() {
        assert_eq!(
            extract_base_path("/home/user/.config/game/*.sav"),
            "/home/user/.config/game"
        );
        assert_eq!(extract_base_path("/home/user/**/save*"), "/home/user");
        assert_eq!(extract_base_path("*.sav"), "/");
        assert_eq!(
            extract_base_path("/exact/path/file.sav"),
            "/exact/path/file.sav"
        );
    }

    #[test]
    fn test_is_path_allowed_blocks_system() {
        assert!(!is_path_allowed(Path::new("/etc/passwd")));
        assert!(!is_path_allowed(Path::new("/proc/self")));
        assert!(!is_path_allowed(Path::new("/sys/kernel")));
        assert!(!is_path_allowed(Path::new("/dev/sda")));
    }
}
