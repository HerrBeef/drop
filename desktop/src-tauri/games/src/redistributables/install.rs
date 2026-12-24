use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use database::RedistributablePlatformInfo;
use database::db::DATA_ROOT_DIR;
use database::platform::Platform;
use log::{debug, error, info};

use super::detect::get_proton_prefix_path;
use super::native::install_native_package;
use super::types::{RedistributableInstallMode, RedistributablePackageFormat};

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
    install_dir: &Path,
    redistributable_id: &str,
    game_id: &str,
    target_platform: Platform,
    proton_path: Option<&str>,
) -> Result<(), InstallError> {
    if let Some(format) = RedistributablePackageFormat::parse(config.package_format.as_deref())
        .map_err(InstallError::InstallFailed)?
    {
        return install_native_package(
            format,
            config,
            installer_path,
            install_dir,
            redistributable_id,
            target_platform,
        );
    }

    let install_mode = RedistributableInstallMode::from(config.install_mode.as_str());
    info!(
        "Installing redistributable with mode {:?} on {:?}",
        install_mode, target_platform
    );

    match install_mode {
        RedistributableInstallMode::Native => {
            install_native(config, installer_path, target_platform)
        }
        RedistributableInstallMode::ProtonPrefix => install_proton_prefix(
            config,
            installer_path,
            game_id,
            proton_path,
            target_platform,
        ),
    }
}

/// Install natively (directly on the host system)
fn install_native(
    config: &RedistributablePlatformInfo,
    installer_path: &Path,
    target_platform: Platform,
) -> Result<(), InstallError> {
    #[cfg(target_os = "windows")]
    {
        if target_platform != Platform::Windows {
            return Err(InstallError::UnsupportedPlatform);
        }
        run_windows_command(&config.install_command, installer_path)
    }

    #[cfg(target_os = "linux")]
    {
        if target_platform == Platform::Windows {
            return Err(InstallError::UnsupportedPlatform);
        }
        let command_template = config
            .install_command
            .replace("{file}", &installer_path.to_string_lossy());
        debug!("native install command: {}", command_template);
        run_unix_command(&command_template)
    }

    #[cfg(target_os = "macos")]
    {
        if target_platform != Platform::macOS {
            return Err(InstallError::UnsupportedPlatform);
        }
        let command_template = config
            .install_command
            .replace("{file}", &installer_path.to_string_lossy());
        debug!("native install command: {}", command_template);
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
    target_platform: Platform,
) -> Result<(), InstallError> {
    use client::umu::UMU_LAUNCHER;
    use std::{ffi::OsString, fs::create_dir_all};

    if target_platform != Platform::Windows {
        return Err(InstallError::UnsupportedPlatform);
    }

    let proton = proton_path.ok_or(InstallError::NoProtonPath)?;

    let pfx_dir = get_proton_prefix_path(game_id);
    create_dir_all(&pfx_dir)?;

    let command_template = config
        .install_command
        .replace("{file}", &installer_path.to_string_lossy());

    let environment = vec![
        (OsString::from("GAMEID"), OsString::from("umu-default")),
        (OsString::from("PROTONPATH"), OsString::from(proton)),
        (OsString::from("WINEPREFIX"), pfx_dir.into_os_string()),
    ];
    let mut full_command = UMU_LAUNCHER
        .as_ref()
        .ok_or(InstallError::NoProtonPath)?
        .command(environment)
        .into_shell_command();
    full_command.push(' ');
    full_command.push_str(&command_template);

    info!("proton prefix install command: {}", full_command);

    run_unix_command(&full_command)
}

#[cfg(not(target_os = "linux"))]
fn install_proton_prefix(
    _config: &RedistributablePlatformInfo,
    _installer_path: &Path,
    _game_id: &str,
    _proton_path: Option<&str>,
    _target_platform: Platform,
) -> Result<(), InstallError> {
    Err(InstallError::UnsupportedPlatform)
}

#[cfg(any(target_os = "windows", test))]
fn parse_windows_command(command: &str) -> Result<Vec<String>, InstallError> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut chars = command.chars().peekable();
    let mut in_quotes = false;
    let mut arg_started = false;

    while let Some(ch) = chars.next() {
        match ch {
            ' ' | '\t' if !in_quotes => {
                if arg_started {
                    args.push(std::mem::take(&mut current));
                    arg_started = false;
                }
            }
            '\\' => {
                let mut backslashes = 1;
                while chars.peek() == Some(&'\\') {
                    backslashes += 1;
                    chars.next();
                }

                if chars.peek() == Some(&'"') {
                    chars.next();
                    current.extend(std::iter::repeat_n('\\', backslashes / 2));
                    if backslashes % 2 == 0 {
                        in_quotes = !in_quotes;
                    } else {
                        current.push('"');
                    }
                } else {
                    current.extend(std::iter::repeat_n('\\', backslashes));
                }
                arg_started = true;
            }
            '"' => {
                in_quotes = !in_quotes;
                arg_started = true;
            }
            _ => {
                current.push(ch);
                arg_started = true;
            }
        }
    }

    if in_quotes {
        return Err(InstallError::CommandParseFailed(
            "unclosed double quote".into(),
        ));
    }
    if arg_started {
        args.push(current);
    }
    Ok(args)
}

#[cfg(any(target_os = "windows", test))]
fn instantiate_windows_command(
    command_template: &str,
    installer_path: &Path,
) -> Result<Vec<String>, InstallError> {
    let installer_path = installer_path.to_string_lossy();
    let args = parse_windows_command(command_template)?
        .into_iter()
        .map(|arg| arg.replace("{file}", &installer_path))
        .collect::<Vec<_>>();

    if args.is_empty() {
        return Err(InstallError::CommandParseFailed("empty command".into()));
    }
    Ok(args)
}

#[cfg(target_os = "windows")]
fn run_windows_command(command_template: &str, installer_path: &Path) -> Result<(), InstallError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let output = if command_template.to_lowercase().contains("msiexec") {
        let command = command_template.replace("{file}", &installer_path.to_string_lossy());
        Command::new("cmd")
            .args(["/C", &command])
            .creation_flags(CREATE_NO_WINDOW)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()?
    } else {
        let parts = instantiate_windows_command(command_template, installer_path)?;
        debug!("native install arguments: {:?}", parts);
        Command::new(&parts[0])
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quoted_placeholder_preserves_installer_path() {
        let path = Path::new(r#"C:\Users\Test User\installer.exe"#);
        let args =
            instantiate_windows_command(r#""{file}" /install /quiet /norestart"#, path).unwrap();

        assert_eq!(
            args,
            vec![
                path.to_string_lossy().to_string(),
                "/install".into(),
                "/quiet".into(),
                "/norestart".into(),
            ]
        );
    }

    #[test]
    fn unquoted_placeholder_is_still_one_argument() {
        let path = Path::new(r#"C:\Users\Test User\installer.exe"#);
        let args = instantiate_windows_command(r#"/setup {file} /qn"#, path).unwrap();

        assert_eq!(
            args,
            vec![
                "/setup".to_string(),
                path.to_string_lossy().to_string(),
                "/qn".to_string(),
            ]
        );
    }

    #[test]
    fn parses_quoted_executable_and_escaped_quotes() {
        let args = parse_windows_command(
            "\"C:\\Program Files\\setup.exe\" /name \"A \\\"quoted\\\" value\"",
        )
        .unwrap();

        assert_eq!(
            args,
            vec![
                "C:\\Program Files\\setup.exe".to_string(),
                "/name".to_string(),
                "A \"quoted\" value".to_string(),
            ]
        );
    }

    #[test]
    fn preserves_trailing_backslash_in_quoted_argument() {
        let args = parse_windows_command(r#""C:\Program Files\\" /quiet"#).unwrap();

        assert_eq!(args[0], r#"C:\Program Files\"#);
        assert_eq!(args[1], "/quiet");
    }

    #[test]
    fn preserves_empty_quoted_argument() {
        let args = parse_windows_command("\"C:\\setup.exe\" \"\"").unwrap();

        assert_eq!(args, vec!["C:\\setup.exe", ""]);
    }

    #[test]
    fn rejects_unclosed_quotes_and_empty_commands() {
        assert!(parse_windows_command("\"{file}").is_err());
        assert!(instantiate_windows_command("  ", Path::new("installer.exe")).is_err());
    }
}
