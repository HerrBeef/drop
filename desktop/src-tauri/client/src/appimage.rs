use std::{
    collections::HashMap,
    env,
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
    process::Command,
};

pub fn sanitize_appimage_command(command: &mut Command) {
    let environment = env::vars_os().collect();
    sanitize_appimage_command_with_env(command, &environment);
}

fn sanitize_appimage_command_with_env(
    command: &mut Command,
    environment: &HashMap<OsString, OsString>,
) {
    let Some(appdir) = environment.get(OsStr::new("APPDIR")).map(PathBuf::from) else {
        return;
    };

    let mut sanitized_python = false;
    if environment
        .get(OsStr::new("PYTHONHOME"))
        .is_some_and(|value| Path::new(value).starts_with(&appdir))
    {
        command.env_remove("PYTHONHOME");
        sanitized_python = true;
    }

    for key in ["PYTHONPATH", "LD_LIBRARY_PATH"] {
        let Some(value) = environment.get(OsStr::new(key)) else {
            continue;
        };
        let mut retained = Vec::new();
        let mut removed = false;
        for path in env::split_paths(value) {
            if path.starts_with(&appdir) {
                removed = true;
            } else {
                retained.push(path);
            }
        }
        if !removed {
            continue;
        }

        sanitized_python |= key == "PYTHONPATH";
        if retained.is_empty() {
            command.env_remove(key);
            continue;
        }
        match env::join_paths(retained) {
            Ok(value) => {
                command.env(key, value);
            }
            Err(_) => {
                command.env_remove(key);
            }
        }
    }

    if sanitized_python && environment.contains_key(OsStr::new("PYTHONDONTWRITEBYTECODE")) {
        command.env_remove("PYTHONDONTWRITEBYTECODE");
    }
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    fn environment(entries: &[(&str, &OsStr)]) -> HashMap<OsString, OsString> {
        entries
            .iter()
            .map(|(key, value)| (OsString::from(key), value.to_os_string()))
            .collect()
    }

    fn overrides(command: &Command) -> HashMap<OsString, Option<OsString>> {
        command
            .get_envs()
            .map(|(key, value)| (key.to_os_string(), value.map(OsStr::to_os_string)))
            .collect()
    }

    #[test]
    fn ignores_environments_outside_appimage() {
        let environment = environment(&[
            ("PYTHONHOME", OsStr::new("/usr")),
            ("PYTHONPATH", OsStr::new("/opt/python")),
            ("LD_LIBRARY_PATH", OsStr::new("/opt/lib")),
            ("PYTHONDONTWRITEBYTECODE", OsStr::new("1")),
        ]);
        let mut command = Command::new("game");

        sanitize_appimage_command_with_env(&mut command, &environment);

        assert!(overrides(&command).is_empty());
    }

    #[test]
    fn preserves_user_values_outside_appdir() {
        let environment = environment(&[
            ("APPDIR", OsStr::new("/tmp/.mount_Headwater")),
            ("PYTHONHOME", OsStr::new("/usr")),
            ("PYTHONPATH", OsStr::new("/opt/python")),
            ("LD_LIBRARY_PATH", OsStr::new("/opt/lib")),
            ("PYTHONDONTWRITEBYTECODE", OsStr::new("1")),
        ]);
        let mut command = Command::new("game");

        sanitize_appimage_command_with_env(&mut command, &environment);

        assert!(overrides(&command).is_empty());
    }

    #[test]
    fn removes_only_appdir_entries() {
        let appdir = Path::new("/tmp/.mount_Headwater");
        let pythonpath = env::join_paths([
            appdir.join("usr/share/pyshared"),
            PathBuf::from("/opt/python"),
        ])
        .unwrap();
        let library_path =
            env::join_paths([appdir.join("usr/lib"), PathBuf::from("/opt/lib")]).unwrap();
        let pythonhome = appdir.join("usr");
        let environment = environment(&[
            ("APPDIR", appdir.as_os_str()),
            ("PYTHONHOME", pythonhome.as_os_str()),
            ("PYTHONPATH", pythonpath.as_os_str()),
            ("LD_LIBRARY_PATH", library_path.as_os_str()),
            ("PYTHONDONTWRITEBYTECODE", OsStr::new("1")),
        ]);
        let mut command = Command::new("game");

        sanitize_appimage_command_with_env(&mut command, &environment);

        let overrides = overrides(&command);
        assert_eq!(overrides.get(OsStr::new("PYTHONHOME")), Some(&None));
        assert_eq!(
            overrides.get(OsStr::new("PYTHONDONTWRITEBYTECODE")),
            Some(&None)
        );
        assert_eq!(
            overrides.get(OsStr::new("PYTHONPATH")),
            Some(&Some(OsString::from("/opt/python")))
        );
        assert_eq!(
            overrides.get(OsStr::new("LD_LIBRARY_PATH")),
            Some(&Some(OsString::from("/opt/lib")))
        );
    }

    #[test]
    fn removes_appdir_only_path_lists() {
        let appdir = Path::new("/tmp/.mount_Headwater");
        let pythonpath = appdir.join("usr/share/pyshared").into_os_string();
        let library_path = appdir.join("usr/lib").into_os_string();
        let environment = environment(&[
            ("APPDIR", appdir.as_os_str()),
            ("PYTHONPATH", pythonpath.as_os_str()),
            ("LD_LIBRARY_PATH", library_path.as_os_str()),
        ]);
        let mut command = Command::new("game");

        sanitize_appimage_command_with_env(&mut command, &environment);

        let overrides = overrides(&command);
        assert_eq!(overrides.get(OsStr::new("PYTHONPATH")), Some(&None));
        assert_eq!(overrides.get(OsStr::new("LD_LIBRARY_PATH")), Some(&None));
        assert!(!overrides.contains_key(OsStr::new("PYTHONDONTWRITEBYTECODE")));
    }

    #[test]
    fn does_not_match_appdir_path_prefixes() {
        let environment = environment(&[
            ("APPDIR", OsStr::new("/tmp/.mount_Headwater")),
            ("PYTHONHOME", OsStr::new("/tmp/.mount_Headwater-other/usr")),
        ]);
        let mut command = Command::new("game");

        sanitize_appimage_command_with_env(&mut command, &environment);

        assert!(overrides(&command).is_empty());
    }

    #[test]
    fn sanitized_command_can_import_python_encodings() {
        let python = Path::new("/usr/bin/python3");
        if !python.is_file() {
            return;
        }

        let appdir = env::temp_dir().join(format!(
            "headwater-appimage-{}-missing-python",
            std::process::id()
        ));
        let pythonhome = appdir.join("usr").into_os_string();
        let pythonpath = appdir.join("usr/share/pyshared").into_os_string();
        let environment = environment(&[
            ("APPDIR", appdir.as_os_str()),
            ("PYTHONHOME", pythonhome.as_os_str()),
            ("PYTHONPATH", pythonpath.as_os_str()),
            ("PYTHONDONTWRITEBYTECODE", OsStr::new("1")),
        ]);
        let mut command = Command::new(python);
        command.args(["-c", "import encodings"]);
        for (key, value) in &environment {
            command.env(key, value);
        }

        sanitize_appimage_command_with_env(&mut command, &environment);

        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}
