use std::{
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::LazyLock,
};

use log::info;

use crate::appimage::sanitize_appimage_command;

pub static UMU_LAUNCHER: LazyLock<Option<UmuLauncher>> = LazyLock::new(|| {
    let launcher = get_umu_launcher();
    info!("{launcher:?}");
    launcher
});

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum UmuLauncher {
    Direct(PathBuf),
    FlatpakHost,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UmuCommand {
    program: PathBuf,
    args: Vec<OsString>,
    environment: Vec<(OsString, OsString)>,
}

impl UmuLauncher {
    pub fn command(&self, environment: Vec<(OsString, OsString)>) -> UmuCommand {
        match self {
            Self::Direct(program) => UmuCommand {
                program: program.clone(),
                args: Vec::new(),
                environment,
            },
            Self::FlatpakHost => {
                let mut args = vec![OsString::from("--host")];
                for (key, value) in environment {
                    let mut option = OsString::from("--env=");
                    option.push(key);
                    option.push("=");
                    option.push(value);
                    args.push(option);
                }
                args.push(OsString::from(UMU_BASE_LAUNCHER_EXECUTABLE));
                UmuCommand {
                    program: PathBuf::from("flatpak-spawn"),
                    args,
                    environment: Vec::new(),
                }
            }
        }
    }

    fn detection_command(&self) -> Command {
        let mut command = self.command(Vec::new());
        command.args.push(OsString::from("--help"));
        let parts = command.into_parts();
        let (program, args) = parts
            .split_first()
            .expect("UMU commands always have a program");
        let mut process = Command::new(program);
        process.args(args);
        process
    }
}

impl UmuCommand {
    pub fn into_parts(self) -> Vec<OsString> {
        let mut parts = Vec::with_capacity(self.environment.len() + self.args.len() + 1);
        for (key, value) in self.environment {
            let mut assignment = key;
            assignment.push("=");
            assignment.push(value);
            parts.push(assignment);
        }
        parts.push(self.program.into_os_string());
        parts.extend(self.args);
        parts
    }

    pub fn into_shell_command(self) -> String {
        self.into_parts()
            .iter()
            .map(|part| quote_shell_argument(part))
            .collect::<Vec<_>>()
            .join(" ")
    }
}

fn quote_shell_argument(argument: &OsStr) -> String {
    format!("'{}'", argument.to_string_lossy().replace('\'', "'\\''"))
}

const UMU_BASE_LAUNCHER_EXECUTABLE: &str = "umu-run";
const UMU_INSTALL_DIRS: [&str; 4] = ["/app/share", "/usr/local/share", "/usr/share", "/opt"];

fn get_umu_launcher() -> Option<UmuLauncher> {
    if Path::new("/.flatpak-info").exists() {
        let launcher = UmuLauncher::FlatpakHost;
        return check_executable_exists(&launcher).then_some(launcher);
    }

    let launcher = UmuLauncher::Direct(PathBuf::from(UMU_BASE_LAUNCHER_EXECUTABLE));
    if check_executable_exists(&launcher) {
        return Some(launcher);
    }

    for dir in UMU_INSTALL_DIRS {
        let launcher = UmuLauncher::Direct(PathBuf::from(dir).join(UMU_BASE_LAUNCHER_EXECUTABLE));
        if check_executable_exists(&launcher) {
            return Some(launcher);
        }
    }
    None
}

fn check_executable_exists(launcher: &UmuLauncher) -> bool {
    let mut command = launcher.detection_command();
    sanitize_appimage_command(&mut command);
    command
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|status| status.success())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use std::{fs, os::unix::fs::PermissionsExt};

    use super::*;

    fn environment(entries: &[(&str, &str)]) -> Vec<(OsString, OsString)> {
        entries
            .iter()
            .map(|(key, value)| (OsString::from(key), OsString::from(value)))
            .collect()
    }

    #[test]
    fn direct_command_preserves_environment_and_executable() {
        let launcher = UmuLauncher::Direct(PathBuf::from("/usr/bin/umu-run"));

        let parts = launcher
            .command(environment(&[
                ("GAMEID", "umu-default"),
                ("PROTONPATH", "/tmp/Proton GE"),
            ]))
            .into_parts();

        assert_eq!(
            parts,
            vec![
                OsString::from("GAMEID=umu-default"),
                OsString::from("PROTONPATH=/tmp/Proton GE"),
                OsString::from("/usr/bin/umu-run"),
            ]
        );
    }

    #[test]
    fn flatpak_command_forwards_environment_to_host() {
        let parts = UmuLauncher::FlatpakHost
            .command(environment(&[
                ("GAMEID", "umu-default"),
                ("PROTONPATH", "/tmp/Proton GE"),
            ]))
            .into_parts();

        assert_eq!(
            parts,
            vec![
                OsString::from("flatpak-spawn"),
                OsString::from("--host"),
                OsString::from("--env=GAMEID=umu-default"),
                OsString::from("--env=PROTONPATH=/tmp/Proton GE"),
                OsString::from("umu-run"),
            ]
        );
    }

    #[test]
    fn shell_command_quotes_spaces_and_single_quotes() {
        let command =
            UmuLauncher::Direct(PathBuf::from("/usr/bin/umu-run")).command(environment(&[
                ("GAMEID", "umu-default"),
                ("PROTONPATH", "/tmp/Proton O'GE"),
            ]));

        assert_eq!(
            command.into_shell_command(),
            "'GAMEID=umu-default' 'PROTONPATH=/tmp/Proton O'\\''GE' '/usr/bin/umu-run'"
        );
    }

    #[test]
    fn flatpak_detection_uses_host_help_command() {
        let command = UmuLauncher::FlatpakHost.detection_command();

        assert_eq!(command.get_program(), "flatpak-spawn");
        assert_eq!(
            command.get_args().collect::<Vec<_>>(),
            vec!["--host", "umu-run", "--help"]
        );
    }

    #[test]
    fn detection_requires_a_successful_exit_status() {
        let root =
            std::env::temp_dir().join(format!("headwater-umu-detection-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        let succeeding = root.join("succeeding");
        let failing = root.join("failing");
        fs::write(&succeeding, "#!/bin/sh\nexit 0\n").unwrap();
        fs::write(&failing, "#!/bin/sh\nexit 1\n").unwrap();
        fs::set_permissions(&succeeding, fs::Permissions::from_mode(0o755)).unwrap();
        fs::set_permissions(&failing, fs::Permissions::from_mode(0o755)).unwrap();

        assert!(check_executable_exists(&UmuLauncher::Direct(succeeding)));
        assert!(!check_executable_exists(&UmuLauncher::Direct(failing)));

        fs::remove_dir_all(root).unwrap();
    }
}
