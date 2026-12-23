use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use database::RedistributablePlatformInfo;
use database::db::DATA_ROOT_DIR;
use database::platform::Platform;
use log::{debug, error, info};

use super::detect::get_proton_prefix_path;
use super::types::RedistributableInstallMode;

#[derive(Debug)]
pub enum InstallError {
    Io(std::io::Error),
    InstallFailed(String),
    UnsupportedPlatform,
    NoProtonPath,
    CommandParseFailed(String),
}

impl std::fmt::Display for InstallError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Io(e) => write!(f, "IO error: {e}"),
            Self::InstallFailed(msg) => write!(f, "Install failed: {msg}"),
            Self::UnsupportedPlatform => write!(f, "Unsupported platform for this install mode"),
            Self::NoProtonPath => write!(f, "No proton path configured"),
            Self::CommandParseFailed(msg) => write!(f, "Failed to parse command: {msg}"),
        }
    }
}

impl std::error::Error for InstallError {}

impl From<std::io::Error> for InstallError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

/// Execute the install command for a redistributable
pub fn execute_install(
    config: &RedistributablePlatformInfo,
    installer_path: &Path,
    game_id: &str,
    target_platform: Platform,
    proton_path: Option<&str>,
) -> Result<(), InstallError> {
    let install_mode = RedistributableInstallMode::from(config.install_mode.as_str());
    info!(
        "Installing redistributable with mode {:?} on {:?}",
        install_mode, target_platform
    );

    match install_mode {
        RedistributableInstallMode::Native => {
            install_native(config, installer_path, target_platform)
        }
        RedistributableInstallMode::ProtonPrefix => {
            install_proton_prefix(config, installer_path, game_id, proton_path)
        }
    }
}

/// Install natively (directly on the host system)
fn install_native(
    config: &RedistributablePlatformInfo,
    installer_path: &Path,
    target_platform: Platform,
) -> Result<(), InstallError> {
    let command_template = config
        .install_command
        .replace("{file}", &installer_path.to_string_lossy());

    debug!("native install command: {}", command_template);

    #[cfg(target_os = "windows")]
    {
        if target_platform != Platform::Windows {
            return Err(InstallError::UnsupportedPlatform);
        }
        run_windows_command(&command_template)
    }

    #[cfg(target_os = "linux")]
    {
        if target_platform == Platform::Windows {
            return Err(InstallError::UnsupportedPlatform);
        }
        run_unix_command(&command_template)
    }

    #[cfg(target_os = "macos")]
    {
        if target_platform != Platform::macOS {
            return Err(InstallError::UnsupportedPlatform);
        }
        run_unix_command(&command_template)
    }
}

/// Install inside a proton prefix (for Windows redistributables on Linux)
#[cfg(target_os = "linux")]
fn install_proton_prefix(
    config: &RedistributablePlatformInfo,
    installer_path: &Path,
    game_id: &str,
    proton_path: Option<&str>,
) -> Result<(), InstallError> {
    use client::compat::UMU_LAUNCHER_EXECUTABLE;
    use std::fs::create_dir_all;

    let umu_run = UMU_LAUNCHER_EXECUTABLE
        .as_ref()
        .ok_or(InstallError::NoProtonPath)?;

    let proton = proton_path.ok_or(InstallError::NoProtonPath)?;

    let pfx_dir = get_proton_prefix_path(game_id);
    create_dir_all(&pfx_dir)?;

    let command_template = config
        .install_command
        .replace("{file}", &installer_path.to_string_lossy());

    let game_id_env = format!("GAMEID=umu-default");
    let proton_env = format!("PROTONPATH={}", proton);
    let wineprefix_env = format!("WINEPREFIX={}", pfx_dir.to_string_lossy());

    let full_command = format!(
        "{} {} {} {:?} {}",
        game_id_env, proton_env, wineprefix_env, umu_run, command_template
    );

    info!("proton prefix install command: {}", full_command);

    run_unix_command(&full_command)
}

#[cfg(not(target_os = "linux"))]
fn install_proton_prefix(
    _config: &RedistributablePlatformInfo,
    _installer_path: &Path,
    _game_id: &str,
    _proton_path: Option<&str>,
) -> Result<(), InstallError> {
    Err(InstallError::UnsupportedPlatform)
}

#[cfg(target_os = "windows")]
fn run_windows_command(command: &str) -> Result<(), InstallError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let output = if command.to_lowercase().contains("msiexec") {
        Command::new("cmd")
            .args(["/C", command])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()?
    } else {
        let parts: Vec<&str> = command.split_whitespace().collect();
        if parts.is_empty() {
            return Err(InstallError::CommandParseFailed("empty command".into()));
        }
        Command::new(parts[0])
            .args(&parts[1..])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()?
    };

    if output.status.success() {
        info!("install completed successfully");
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        error!("install failed: {}", stderr);
        Err(InstallError::InstallFailed(format!(
            "exit code {:?}: {}",
            output.status.code(),
            stderr
        )))
    }
}

#[cfg(not(target_os = "windows"))]
fn run_unix_command(command: &str) -> Result<(), InstallError> {
    debug!("running unix command: {}", command);

    let output = Command::new("sh")
        .args(["-c", command])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()?;

    if output.status.success() {
        info!("install completed successfully");
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        error!("install failed: {}", stderr);
        Err(InstallError::InstallFailed(format!(
            "exit code {:?}: {}",
            output.status.code(),
            stderr
        )))
    }
}

#[cfg(target_os = "windows")]
fn run_unix_command(_command: &str) -> Result<(), InstallError> {
    Err(InstallError::UnsupportedPlatform)
}

/// Get the directory where redistributable installers are cached
pub fn get_redistributable_cache_dir() -> PathBuf {
    DATA_ROOT_DIR.join("redistributables")
}
