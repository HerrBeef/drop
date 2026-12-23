use std::path::{Path, PathBuf};
use std::process::Command;

use database::db::DATA_ROOT_DIR;
use database::RedistributablePlatformInfo;
use log::{debug, warn};

use super::types::RedistributableDetectionType;

/// Get the proton prefix path for a given game ID
pub fn get_proton_prefix_path(game_id: &str) -> PathBuf {
    DATA_ROOT_DIR.join("pfx").join(game_id)
}

/// Get the path to a file inside the proton prefix's C: drive
pub fn get_proton_file_path(game_id: &str, windows_path: &str) -> PathBuf {
    let prefix = get_proton_prefix_path(game_id);
    let normalized = windows_path
        .replace('\\', "/")
        .trim_start_matches("/")
        .to_string();
    let without_drive = if normalized.len() >= 2 && normalized.chars().nth(1) == Some(':') {
        normalized[2..].trim_start_matches('/').to_string()
    } else {
        normalized
    };
    prefix.join("drive_c").join(without_drive)
}

/// Detect if a redistributable is already installed
pub fn detect_installed(
    config: &RedistributablePlatformInfo,
    game_id: &str,
    _install_dir: &Path,
) -> bool {
    let detection_type = RedistributableDetectionType::from(config.detection_type.as_str());
    match detection_type {
        RedistributableDetectionType::File => detect_file(&config.detection_value),
        RedistributableDetectionType::Registry => detect_registry(&config.detection_value),
        RedistributableDetectionType::Command => detect_command(&config.detection_value),
        RedistributableDetectionType::ProtonFile => {
            detect_proton_file(game_id, &config.detection_value)
        }
    }
}

fn detect_file(path: &str) -> bool {
    let expanded = expand_env_vars(path);
    let result = Path::new(&expanded).exists();
    debug!("file detection for '{}': {}", expanded, result);
    result
}

fn detect_proton_file(game_id: &str, windows_path: &str) -> bool {
    let proton_path = get_proton_file_path(game_id, windows_path);
    let result = proton_path.exists();
    debug!(
        "proton file detection for '{}' at '{}': {}",
        windows_path,
        proton_path.display(),
        result
    );
    result
}

#[cfg(target_os = "windows")]
fn detect_registry(key_path: &str) -> bool {
    let output = Command::new("reg").args(["query", key_path]).output();

    match output {
        Ok(out) => {
            let result = out.status.success();
            debug!("registry detection for '{}': {}", key_path, result);
            result
        }
        Err(e) => {
            warn!("failed to query registry '{}': {}", key_path, e);
            false
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn detect_registry(key_path: &str) -> bool {
    debug!(
        "registry detection on non-Windows not supported for '{}'",
        key_path
    );
    false
}

fn detect_command(command: &str) -> bool {
    let expanded = expand_env_vars(command);

    #[cfg(target_os = "windows")]
    let output = Command::new("cmd").args(["/C", &expanded]).output();

    #[cfg(not(target_os = "windows"))]
    let output = Command::new("sh").args(["-c", &expanded]).output();

    match output {
        Ok(out) => {
            let result = out.status.success();
            debug!("command detection for '{}': {}", expanded, result);
            result
        }
        Err(e) => {
            warn!("failed to run detection command '{}': {}", expanded, e);
            false
        }
    }
}

/// Expand environment variables in a path string
fn expand_env_vars(input: &str) -> String {
    let mut result = input.to_string();

    #[cfg(target_os = "windows")]
    {
        let re = regex::Regex::new(r"%([^%]+)%").unwrap();
        result = re
            .replace_all(&result, |caps: &regex::Captures| {
                std::env::var(&caps[1]).unwrap_or_else(|_| caps[0].to_string())
            })
            .to_string();
    }

    #[cfg(not(target_os = "windows"))]
    {
        let re = regex::Regex::new(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?").unwrap();
        result = re
            .replace_all(&result, |caps: &regex::Captures| {
                std::env::var(&caps[1]).unwrap_or_else(|_| caps[0].to_string())
            })
            .to_string();
    }

    result
}
