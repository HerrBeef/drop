use std::{
    ffi::OsString,
    path::{Component, Path},
    process::{Command, Stdio},
};

use database::platform::Platform;
use log::warn;

use crate::redistributables::detect::get_proton_prefix_path;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CommandOperation {
    Setup,
    PostInstall,
    Uninstall,
}

impl CommandOperation {
    fn as_str(self) -> &'static str {
        match self {
            Self::Setup => "setup",
            Self::PostInstall => "post-install",
            Self::Uninstall => "uninstall",
        }
    }

    fn noun(self) -> &'static str {
        match self {
            Self::Setup => "setup installer",
            Self::PostInstall => "post-install script",
            Self::Uninstall => "uninstaller",
        }
    }

    fn plural_noun(self) -> &'static str {
        match self {
            Self::Setup => "setup installers",
            Self::PostInstall => "post-install scripts",
            Self::Uninstall => "uninstallers",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum CommandMode {
    Native,
    ProtonPrefix,
}

impl CommandMode {
    pub fn parse(value: &str, operation: CommandOperation) -> Result<Self, String> {
        match value.to_lowercase().as_str() {
            "native" => Ok(Self::Native),
            "proton-prefix" | "protonprefix" => Ok(Self::ProtonPrefix),
            "apk" => Err(format!(
                "APK {} are installed by Android clients, not the desktop client",
                operation.plural_noun()
            )),
            _ => Err(format!("unsupported {} mode: {value}", operation.as_str())),
        }
    }
}

pub struct CommandSpec<'a> {
    pub command: &'a str,
    pub platform: Platform,
    pub host_platform: Platform,
    pub install_mode: &'a str,
}

pub struct CommandContext<'a> {
    pub operation: CommandOperation,
    pub command_id: &'a str,
    pub game_id: &'a str,
    pub version_id: &'a str,
    pub target_platform: Platform,
    pub install_dir: &'a Path,
}

pub fn platform_name(platform: Platform) -> String {
    format!("{platform:?}").to_lowercase()
}

fn context_environment(context: &CommandContext) -> Vec<(OsString, OsString)> {
    let mut environment = vec![
        (
            OsString::from("HEADWATER_GAME_ID"),
            OsString::from(context.game_id),
        ),
        (
            OsString::from("HEADWATER_VERSION_ID"),
            OsString::from(context.version_id),
        ),
        (
            OsString::from("HEADWATER_INSTALL_DIR"),
            context.install_dir.as_os_str().to_os_string(),
        ),
        (
            OsString::from("HEADWATER_TARGET_PLATFORM"),
            OsString::from(platform_name(context.target_platform)),
        ),
        (
            OsString::from("HEADWATER_HOST_PLATFORM"),
            OsString::from(platform_name(Platform::HOST)),
        ),
        (
            OsString::from("HEADWATER_OPERATION"),
            OsString::from(context.operation.as_str()),
        ),
        (
            OsString::from("HEADWATER_COMMAND_ID"),
            OsString::from(context.command_id),
        ),
    ];
    let operation_id = match context.operation {
        CommandOperation::Setup => "HEADWATER_SETUP_ID",
        CommandOperation::PostInstall => "HEADWATER_SCRIPT_ID",
        CommandOperation::Uninstall => "HEADWATER_UNINSTALL_ID",
    };
    environment.push((
        OsString::from(operation_id),
        OsString::from(context.command_id),
    ));
    environment
}

pub fn execute_command(
    spec: &CommandSpec,
    context: &CommandContext,
    proton_path: Option<&str>,
    log_root: &Path,
    fingerprint: &str,
) -> Result<(), String> {
    let mode = CommandMode::parse(spec.install_mode, context.operation)?;
    let environment = context_environment(context);
    let mut command = match mode {
        CommandMode::Native => native_command(spec, context.operation)?,
        CommandMode::ProtonPrefix => proton_command(
            spec,
            context.game_id,
            context.target_platform,
            context.operation,
            proton_path,
            environment.clone(),
        )?,
    };
    command
        .envs(environment)
        .current_dir(context.install_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    match command.output() {
        Ok(output) => {
            let reason = (!output.status.success()).then(|| output_reason(&output));
            write_command_log(
                log_root,
                context.game_id,
                context.operation,
                fingerprint,
                &format!(
                    "status: {}\nstdout:\n{}\nstderr:\n{}\n",
                    output.status,
                    String::from_utf8_lossy(&output.stdout),
                    String::from_utf8_lossy(&output.stderr)
                ),
            );
            match reason {
                Some(reason) => Err(reason),
                None => Ok(()),
            }
        }
        Err(error) => {
            let reason = format!("failed to start {}: {error}", context.operation.noun());
            write_command_log(
                log_root,
                context.game_id,
                context.operation,
                fingerprint,
                &reason,
            );
            Err(reason)
        }
    }
}

#[cfg(target_os = "windows")]
fn native_command(spec: &CommandSpec, operation: CommandOperation) -> Result<Command, String> {
    if spec.platform != Platform::HOST || spec.host_platform != Platform::HOST {
        return Err(format!(
            "native {} require matching target and host platforms",
            operation.plural_noun()
        ));
    }
    let mut command = Command::new("cmd");
    command.args(["/C", spec.command]);
    Ok(command)
}

#[cfg(unix)]
fn native_command(spec: &CommandSpec, operation: CommandOperation) -> Result<Command, String> {
    if spec.platform != Platform::HOST || spec.host_platform != Platform::HOST {
        return Err(format!(
            "native {} require matching target and host platforms",
            operation.plural_noun()
        ));
    }
    let mut command = Command::new("sh");
    command.args(["-c", spec.command]);
    Ok(command)
}

#[cfg(target_os = "linux")]
fn proton_command(
    spec: &CommandSpec,
    game_id: &str,
    target_platform: Platform,
    operation: CommandOperation,
    proton_path: Option<&str>,
    mut environment: Vec<(OsString, OsString)>,
) -> Result<Command, String> {
    use client::umu::UMU_LAUNCHER;

    if spec.platform != Platform::Windows
        || spec.host_platform != Platform::Linux
        || target_platform != Platform::Windows
    {
        return Err(format!(
            "ProtonPrefix {} require a Windows target on Linux",
            operation.plural_noun()
        ));
    }
    let proton_path = proton_path.ok_or_else(|| "no Proton path is configured".to_owned())?;
    let prefix = get_proton_prefix_path(game_id);
    std::fs::create_dir_all(&prefix).map_err(|error| error.to_string())?;
    let mut umu_environment = vec![
        (OsString::from("GAMEID"), OsString::from("umu-default")),
        (OsString::from("PROTONPATH"), OsString::from(proton_path)),
        (OsString::from("WINEPREFIX"), prefix.into_os_string()),
    ];
    umu_environment.append(&mut environment);
    let mut full_command = UMU_LAUNCHER
        .as_ref()
        .ok_or_else(|| "UMU Launcher is unavailable".to_owned())?
        .command(umu_environment)
        .into_shell_command();
    full_command.push(' ');
    full_command.push_str(spec.command);
    let mut command = Command::new("sh");
    command.args(["-c", &full_command]);
    Ok(command)
}

#[cfg(not(target_os = "linux"))]
fn proton_command(
    _spec: &CommandSpec,
    _game_id: &str,
    _target_platform: Platform,
    operation: CommandOperation,
    _proton_path: Option<&str>,
    _environment: Vec<(OsString, OsString)>,
) -> Result<Command, String> {
    Err(format!(
        "ProtonPrefix {} are only supported on Linux",
        operation.plural_noun()
    ))
}

fn output_reason(output: &std::process::Output) -> String {
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    let details = if stderr.trim().is_empty() {
        stdout.trim()
    } else {
        stderr.trim()
    };
    format!(
        "exit code {:?}: {}",
        output.status.code(),
        details.chars().take(4000).collect::<String>()
    )
}

fn valid_log_component(value: &str) -> bool {
    if value.is_empty() || value.contains('/') || value.contains('\\') {
        return false;
    }
    let mut components = Path::new(value).components();
    matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none()
}

fn write_command_log(
    log_root: &Path,
    game_id: &str,
    operation: CommandOperation,
    fingerprint: &str,
    contents: &str,
) {
    if !valid_log_component(game_id) {
        warn!(
            "refusing to write a {} log for an invalid game ID",
            operation.as_str()
        );
        return;
    }
    let directory = log_root.join(game_id);
    if let Err(error) = std::fs::create_dir_all(&directory) {
        warn!(
            "failed to create {} log directory: {error}",
            operation.as_str()
        );
        return;
    }
    let path = directory.join(format!("{}-{fingerprint}.log", operation.as_str()));
    if let Err(error) = std::fs::write(&path, contents) {
        warn!(
            "failed to write {} log {}: {error}",
            operation.as_str(),
            path.display()
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn log_components_reject_path_traversal() {
        for valid in ["game", "game-123", "game_123"] {
            assert!(valid_log_component(valid));
        }
        for invalid in ["", ".", "..", "../game", "game/other", "/game", "a\\b"] {
            assert!(!valid_log_component(invalid), "{invalid}");
        }
    }

    #[test]
    fn mode_parser_accepts_server_values_and_rejects_unknown_values() {
        assert_eq!(
            CommandMode::parse("Native", CommandOperation::PostInstall).unwrap(),
            CommandMode::Native
        );
        assert_eq!(
            CommandMode::parse("ProtonPrefix", CommandOperation::Uninstall).unwrap(),
            CommandMode::ProtonPrefix
        );
        assert_eq!(
            CommandMode::parse("proton-prefix", CommandOperation::PostInstall).unwrap(),
            CommandMode::ProtonPrefix
        );
        assert!(CommandMode::parse("shell", CommandOperation::Uninstall).is_err());
    }
}
