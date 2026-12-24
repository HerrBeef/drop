use std::path::{Path, PathBuf};
use std::process::Command;

use database::RedistributablePlatformInfo;
use database::db::DATA_ROOT_DIR;
#[cfg(target_os = "linux")]
use database::platform::Platform;
use log::{debug, warn};

#[cfg(target_os = "linux")]
use super::native::apply_native_launch_environment;
use super::native::native_redistributable_root;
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
    install_dir: &Path,
    redistributable_id: &str,
) -> bool {
    let detection_type = RedistributableDetectionType::from(config.detection_type.as_str());
    match detection_type {
        RedistributableDetectionType::File => {
            detect_file(&config.detection_value, install_dir, redistributable_id)
        }
        RedistributableDetectionType::Registry => detect_registry(&config.detection_value),
        RedistributableDetectionType::Command => detect_command(
            &config.detection_value,
            install_dir,
            redistributable_id,
            config.package_format.is_some(),
        ),
        RedistributableDetectionType::ProtonFile => {
            detect_proton_file(game_id, &config.detection_value)
        }
    }
}

fn expand_detection_placeholders(
    input: &str,
    install_dir: &Path,
    redistributable_id: &str,
) -> String {
    input
        .replace("{install_dir}", &install_dir.to_string_lossy())
        .replace(
            "{redist_dir}",
            &native_redistributable_root(install_dir, redistributable_id).to_string_lossy(),
        )
}

fn detect_file(path: &str, install_dir: &Path, redistributable_id: &str) -> bool {
    let expanded = expand_env_vars(&expand_detection_placeholders(
        path,
        install_dir,
        redistributable_id,
    ));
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

fn detect_command(
    command: &str,
    install_dir: &Path,
    redistributable_id: &str,
    native_package: bool,
) -> bool {
    let expanded = expand_env_vars(&expand_detection_placeholders(
        command,
        install_dir,
        redistributable_id,
    ));

    #[cfg(target_os = "windows")]
    let mut process = {
        let mut process = Command::new("cmd");
        process.args(["/C", &expanded]);
        process
    };

    #[cfg(not(target_os = "windows"))]
    let mut process = {
        let mut process = Command::new("sh");
        process.args(["-c", &expanded]);
        process
    };

    #[cfg(target_os = "linux")]
    if native_package {
        apply_native_launch_environment(&mut process, Platform::Linux, install_dir);
    }

    #[cfg(not(target_os = "linux"))]
    let _ = native_package;

    let output = process.output();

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

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDir {
        path: PathBuf,
    }

    impl TestDir {
        fn new() -> Self {
            Self::new_in(&std::env::temp_dir())
        }

        fn new_in(parent: &Path) -> Self {
            let path = parent.join(format!("headwater-detection-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir(&path).unwrap();
            Self { path }
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn expands_install_and_redistributable_placeholders() {
        let install_dir = Path::new("/games/example");
        assert_eq!(
            expand_detection_placeholders(
                "{install_dir}/run --libs {redist_dir}/lib",
                install_dir,
                "runtime",
            ),
            "/games/example/run --libs /games/example/.headwater/redistributables/runtime/lib"
        );
    }

    #[cfg(target_os = "linux")]
    mod linux {
        use std::os::unix::fs::PermissionsExt;

        use database::platform::Platform;

        use super::*;

        fn config(detection_type: &str, detection_value: &str) -> RedistributablePlatformInfo {
            RedistributablePlatformInfo {
                platform: Platform::Linux,
                host_platform: Some(Platform::Linux),
                source_type: "url".into(),
                download_url: None,
                object_id: None,
                sha256: Some("a".repeat(64)),
                size: None,
                install_command: String::new(),
                install_mode: "native".into(),
                package_format: Some("appimage".into()),
                detection_type: detection_type.into(),
                detection_value: detection_value.into(),
            }
        }

        #[test]
        fn detects_files_inside_the_per_game_redistributable_root() {
            let temp = TestDir::new();
            let install_dir = temp.path.join("game");
            let root = native_redistributable_root(&install_dir, "runtime");
            std::fs::create_dir_all(&root).unwrap();
            std::fs::write(root.join("application.AppImage"), "application").unwrap();
            let config = config("file", "{redist_dir}/application.AppImage");

            assert!(detect_installed(&config, "game", &install_dir, "runtime"));
            assert!(!detect_installed(&config, "game", &install_dir, "other"));
        }

        #[test]
        fn built_in_command_detection_uses_native_executable_paths() {
            let executable = std::env::current_exe().unwrap();
            let temp = TestDir::new_in(executable.parent().unwrap());
            let install_dir = temp.path.join("game");
            let bin = native_redistributable_root(&install_dir, "runtime").join("bin");
            std::fs::create_dir_all(&bin).unwrap();
            let tool = bin.join("headwater-native-detection-test");
            std::fs::write(&tool, "#!/bin/sh\nexit 0\n").unwrap();
            std::fs::set_permissions(&tool, std::fs::Permissions::from_mode(0o755)).unwrap();
            let mut config = config("command", "headwater-native-detection-test");

            assert!(detect_installed(&config, "game", &install_dir, "runtime"));

            config.package_format = None;
            assert!(!detect_installed(&config, "game", &install_dir, "runtime"));
        }
    }
}
