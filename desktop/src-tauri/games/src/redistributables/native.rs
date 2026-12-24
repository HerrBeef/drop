use std::{
    fs::{self, File},
    path::{Component, Path, PathBuf},
    process::{Command, Output, Stdio},
};

use database::{RedistributablePlatformInfo, platform::Platform};
use log::warn;
use uuid::Uuid;

use super::{
    install::InstallError,
    types::{RedistributableInstallMode, RedistributablePackageFormat},
};

pub fn native_redistributables_root(install_dir: &Path) -> PathBuf {
    install_dir.join(".headwater").join("redistributables")
}

pub fn native_redistributable_root(install_dir: &Path, redistributable_id: &str) -> PathBuf {
    native_redistributables_root(install_dir).join(redistributable_id)
}

pub fn valid_native_redistributable_id(id: &str) -> bool {
    if id.is_empty() || id.contains('/') || id.contains('\\') {
        return false;
    }
    let mut components = Path::new(id).components();
    matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none()
}

pub fn valid_package_sha256(sha256: Option<&str>) -> bool {
    sha256.is_some_and(|sha| sha.len() == 64 && sha.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

struct StagingDirectory {
    operation: PathBuf,
    root: PathBuf,
}

impl StagingDirectory {
    fn new(install_dir: &Path, redistributable_id: &str) -> Result<Self, InstallError> {
        if !valid_native_redistributable_id(redistributable_id) {
            return Err(InstallError::InstallFailed(
                "invalid redistributable ID".into(),
            ));
        }

        let final_root = native_redistributable_root(install_dir, redistributable_id);
        let parent = final_root.parent().ok_or_else(|| {
            InstallError::InstallFailed("invalid redistributable install root".into())
        })?;
        fs::create_dir_all(parent)?;

        let operation = parent.join(format!(".{}.tmp-{}", redistributable_id, Uuid::new_v4()));
        let root = operation.join("root");
        create_private_dir(&operation)?;
        create_private_dir(&root)?;

        Ok(Self { operation, root })
    }

    fn commit(&self, final_root: &Path) -> Result<(), InstallError> {
        validate_staged_tree(&self.root)?;

        let had_existing = match fs::symlink_metadata(final_root) {
            Ok(_) => true,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
            Err(error) => return Err(error.into()),
        };

        if had_existing {
            exchange_paths(&self.root, final_root)?;
        } else {
            fs::rename(&self.root, final_root)?;
        }
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn exchange_paths(first: &Path, second: &Path) -> std::io::Result<()> {
    use std::ffi::CString;
    use std::os::unix::ffi::OsStrExt;

    unsafe extern "C" {
        fn renameat2(
            olddirfd: i32,
            oldpath: *const std::ffi::c_char,
            newdirfd: i32,
            newpath: *const std::ffi::c_char,
            flags: u32,
        ) -> i32;
    }

    let first = CString::new(first.as_os_str().as_bytes())
        .map_err(|_| std::io::Error::new(std::io::ErrorKind::InvalidInput, "invalid path"))?;
    let second = CString::new(second.as_os_str().as_bytes())
        .map_err(|_| std::io::Error::new(std::io::ErrorKind::InvalidInput, "invalid path"))?;
    const AT_FDCWD: i32 = -100;
    const RENAME_EXCHANGE: u32 = 2;

    let result = unsafe {
        renameat2(
            AT_FDCWD,
            first.as_ptr(),
            AT_FDCWD,
            second.as_ptr(),
            RENAME_EXCHANGE,
        )
    };
    if result == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(not(target_os = "linux"))]
fn exchange_paths(_first: &Path, _second: &Path) -> std::io::Result<()> {
    Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "atomic exchange is only supported on Linux",
    ))
}

impl Drop for StagingDirectory {
    fn drop(&mut self) {
        if let Err(error) = remove_path(&self.operation) {
            warn!("failed to clean redistributable staging directory: {error}");
        }
    }
}

fn create_private_dir(path: &Path) -> Result<(), InstallError> {
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(path)?;
    Ok(())
}

fn remove_path(path: &Path) -> std::io::Result<()> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    if metadata.is_dir() && !metadata.file_type().is_symlink() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}

fn normalize_relative(path: &Path) -> Result<PathBuf, InstallError> {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::Normal(value) => normalized.push(value),
            Component::ParentDir => {
                if !normalized.pop() {
                    return Err(InstallError::InstallFailed(format!(
                        "archive path escapes the install root: {}",
                        path.display()
                    )));
                }
            }
            Component::RootDir | Component::Prefix(_) => {
                return Err(InstallError::InstallFailed(format!(
                    "archive contains an absolute path: {}",
                    path.display()
                )));
            }
        }
    }
    Ok(normalized)
}

fn run_capture(command: &mut Command, program: &str) -> Result<Output, InstallError> {
    let output = command.env("LC_ALL", "C").output().map_err(|error| {
        InstallError::InstallFailed(format!("failed to run {program}: {error}"))
    })?;
    if !output.status.success() {
        return Err(InstallError::InstallFailed(format!(
            "{program} exited with {}: {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
        )));
    }
    Ok(output)
}

fn run_to_file(command: &mut Command, program: &str, path: &Path) -> Result<(), InstallError> {
    let file = File::create(path)?;
    let output = command
        .env("LC_ALL", "C")
        .stdout(Stdio::from(file))
        .stderr(Stdio::piped())
        .output()
        .map_err(|error| {
            InstallError::InstallFailed(format!("failed to run {program}: {error}"))
        })?;
    if !output.status.success() {
        return Err(InstallError::InstallFailed(format!(
            "{program} exited with {}: {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
        )));
    }
    Ok(())
}

fn validate_archive_listing(archive: &Path) -> Result<(), InstallError> {
    let mut list = Command::new("tar");
    list.arg("--list")
        .arg("--absolute-names")
        .arg("--quoting-style=escape")
        .arg("--file")
        .arg(archive);
    let output = run_capture(&mut list, "tar")?;
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        if line.is_empty() {
            continue;
        }
        if line.contains('\\') {
            return Err(InstallError::InstallFailed(
                "archive contains an unsupported escaped path".into(),
            ));
        }
        normalize_relative(Path::new(line))?;
    }

    let mut verbose = Command::new("tar");
    verbose
        .arg("--list")
        .arg("--absolute-names")
        .arg("--verbose")
        .arg("--numeric-owner")
        .arg("--quoting-style=escape")
        .arg("--file")
        .arg(archive);
    let output = run_capture(&mut verbose, "tar")?;
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        if line.is_empty() {
            continue;
        }
        if line.contains(" link to ") || line.starts_with('h') {
            return Err(InstallError::InstallFailed(
                "archive hardlinks are not supported".into(),
            ));
        }
        let Some(kind) = line.chars().next() else {
            continue;
        };
        if !['-', 'd', 'l'].contains(&kind) {
            return Err(InstallError::InstallFailed(
                "archive contains a special file".into(),
            ));
        }
    }
    Ok(())
}

fn validate_symlink(root: &Path, canonical_root: &Path, path: &Path) -> Result<(), InstallError> {
    let target = fs::read_link(path)?;
    if target.is_absolute() {
        return Err(InstallError::InstallFailed(format!(
            "archive symlink escapes the install root: {}",
            path.display()
        )));
    }

    let relative = path
        .strip_prefix(root)
        .map_err(|_| InstallError::InstallFailed("invalid staged symlink path".into()))?;
    let parent = relative.parent().unwrap_or_else(|| Path::new(""));
    normalize_relative(&parent.join(target))?;

    if let Ok(resolved) = fs::canonicalize(path)
        && !resolved.starts_with(canonical_root)
    {
        return Err(InstallError::InstallFailed(format!(
            "archive symlink escapes the install root: {}",
            path.display()
        )));
    }
    Ok(())
}

fn validate_staged_tree(root: &Path) -> Result<(), InstallError> {
    let canonical_root = fs::canonicalize(root)?;
    validate_staged_directory(root, root, &canonical_root)
}

fn validate_staged_directory(
    root: &Path,
    directory: &Path,
    canonical_root: &Path,
) -> Result<(), InstallError> {
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        let file_type = entry.file_type()?;

        if file_type.is_symlink() {
            validate_symlink(root, canonical_root, &path)?;
            continue;
        }
        if !file_type.is_dir() && !file_type.is_file() {
            return Err(InstallError::InstallFailed(format!(
                "archive contains a special file: {}",
                path.display()
            )));
        }

        let resolved = fs::canonicalize(&path)?;
        if !resolved.starts_with(canonical_root) {
            return Err(InstallError::InstallFailed(format!(
                "archive path escapes the install root: {}",
                path.display()
            )));
        }
        if file_type.is_dir() {
            validate_staged_directory(root, &path, canonical_root)?;
        }
    }
    Ok(())
}

fn extract_tar(archive: &Path, staging_root: &Path) -> Result<(), InstallError> {
    validate_archive_listing(archive)?;

    let mut extract = Command::new("tar");
    extract
        .arg("--extract")
        .arg("--file")
        .arg(archive)
        .arg("--directory")
        .arg(staging_root)
        .arg("--no-same-owner")
        .arg("--no-same-permissions")
        .arg("--delay-directory-restore");
    run_capture(&mut extract, "tar")?;
    validate_staged_tree(staging_root)
}

#[cfg(target_os = "linux")]
pub fn install_native_package(
    format: RedistributablePackageFormat,
    config: &RedistributablePlatformInfo,
    installer_path: &Path,
    install_dir: &Path,
    redistributable_id: &str,
    target_platform: Platform,
) -> Result<(), InstallError> {
    if target_platform != Platform::Linux
        || RedistributableInstallMode::from(config.install_mode.as_str())
            != RedistributableInstallMode::Native
    {
        return Err(InstallError::UnsupportedPlatform);
    }
    if !valid_package_sha256(config.sha256.as_deref()) {
        return Err(InstallError::InstallFailed(
            "a valid SHA-256 is required for built-in package formats".into(),
        ));
    }
    if !config.install_command.trim().is_empty() {
        return Err(InstallError::InstallFailed(
            "built-in package formats require an empty install command".into(),
        ));
    }

    let staging = StagingDirectory::new(install_dir, redistributable_id)?;
    let final_root = native_redistributable_root(install_dir, redistributable_id);

    match format {
        RedistributablePackageFormat::Tar => extract_tar(installer_path, &staging.root)?,
        RedistributablePackageFormat::Deb => {
            let payload = staging.operation.join("payload.tar");
            let mut command = Command::new("dpkg-deb");
            command.arg("--fsys-tarfile").arg(installer_path);
            run_to_file(&mut command, "dpkg-deb", &payload)?;
            extract_tar(&payload, &staging.root)?;
            fs::remove_file(payload)?;
        }
        RedistributablePackageFormat::Rpm => {
            let payload = staging.operation.join("payload.tar");
            let mut command = Command::new("rpm2archive");
            command.arg("--nocompression").arg(installer_path);
            run_to_file(&mut command, "rpm2archive", &payload)?;
            extract_tar(&payload, &staging.root)?;
            fs::remove_file(payload)?;
        }
        RedistributablePackageFormat::AppImage => {
            let destination = staging.root.join("application.AppImage");
            fs::copy(installer_path, &destination)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&destination, fs::Permissions::from_mode(0o755))?;
            }
            validate_staged_tree(&staging.root)?;
        }
    }

    staging.commit(&final_root)
}

#[cfg(not(target_os = "linux"))]
pub fn install_native_package(
    _format: RedistributablePackageFormat,
    _config: &RedistributablePlatformInfo,
    _installer_path: &Path,
    _install_dir: &Path,
    _redistributable_id: &str,
    _target_platform: Platform,
) -> Result<(), InstallError> {
    Err(InstallError::UnsupportedPlatform)
}

fn collect_matching_paths(root: &Path, predicate: fn(&Path) -> bool, depth: usize) -> Vec<PathBuf> {
    let mut matches = Vec::new();
    if depth == 0 {
        return matches;
    }
    let Ok(entries) = fs::read_dir(root) else {
        return matches;
    };

    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        let path = entry.path();
        if file_type.is_dir() {
            matches.extend(collect_matching_paths(&path, predicate, depth - 1));
        } else if file_type.is_file()
            && predicate(&path)
            && let Some(parent) = path.parent()
        {
            matches.push(parent.to_path_buf());
        }
    }
    matches
}

fn sorted_unique(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut paths = paths;
    paths.sort();
    paths.dedup();
    paths
}

pub fn native_library_paths(install_dir: &Path) -> Vec<PathBuf> {
    sorted_unique(collect_matching_paths(
        &native_redistributables_root(install_dir),
        |path| {
            path.file_name()
                .is_some_and(|name| name.to_string_lossy().contains(".so"))
        },
        7,
    ))
}

pub fn native_pkgconfig_paths(install_dir: &Path) -> Vec<PathBuf> {
    sorted_unique(collect_matching_paths(
        &native_redistributables_root(install_dir),
        |path| path.extension().is_some_and(|extension| extension == "pc"),
        7,
    ))
}

#[cfg(unix)]
pub fn native_executable_paths(install_dir: &Path) -> Vec<PathBuf> {
    use std::os::unix::fs::PermissionsExt;

    sorted_unique(collect_matching_paths(
        &native_redistributables_root(install_dir),
        |path| fs::metadata(path).is_ok_and(|metadata| metadata.permissions().mode() & 0o111 != 0),
        7,
    ))
}

#[cfg(not(unix))]
pub fn native_executable_paths(_install_dir: &Path) -> Vec<PathBuf> {
    Vec::new()
}

fn prepend_environment(command: &mut Command, key: &str, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }

    let mut combined = paths;
    let existing = match command
        .get_envs()
        .find(|(existing_key, _)| *existing_key == std::ffi::OsStr::new(key))
    {
        Some((_, Some(value))) => Some(value.to_os_string()),
        Some((_, None)) => None,
        None => std::env::var_os(key),
    };
    if let Some(existing) = existing {
        combined.extend(std::env::split_paths(&existing));
    }
    match std::env::join_paths(combined) {
        Ok(value) => {
            command.env(key, value);
        }
        Err(error) => warn!("failed to construct {key}: {error}"),
    }
}

pub fn apply_native_launch_environment(
    command: &mut Command,
    target_platform: Platform,
    install_dir: &Path,
) {
    #[cfg(target_os = "linux")]
    if target_platform == Platform::Linux {
        command.env(
            "HEADWATER_REDIST_ROOT",
            native_redistributables_root(install_dir),
        );
        prepend_environment(
            command,
            "LD_LIBRARY_PATH",
            native_library_paths(install_dir),
        );
        prepend_environment(
            command,
            "PKG_CONFIG_PATH",
            native_pkgconfig_paths(install_dir),
        );
        prepend_environment(command, "PATH", native_executable_paths(install_dir));
    }

    #[cfg(not(target_os = "linux"))]
    let _ = (command, target_platform, install_dir);
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDir {
        path: PathBuf,
    }

    impl TestDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("headwater-native-{}", Uuid::new_v4()));
            fs::create_dir(&path).unwrap();
            Self { path }
        }

        fn path(&self) -> &Path {
            &self.path
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn run(command: &mut Command) {
        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "command failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }

    fn config(format: &str) -> RedistributablePlatformInfo {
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
            package_format: Some(format.into()),
            detection_type: "file".into(),
            detection_value: "{redist_dir}".into(),
        }
    }

    #[test]
    fn validates_ids_and_package_hashes() {
        for valid in ["runtime", "directx-2024", "runtime_1.0"] {
            assert!(valid_native_redistributable_id(valid));
        }
        for invalid in ["", ".", "..", "../runtime", "a/b", "a\\b", "/runtime"] {
            assert!(!valid_native_redistributable_id(invalid), "{invalid}");
        }

        assert!(valid_package_sha256(Some(&"a".repeat(64))));
        assert!(valid_package_sha256(Some(&"A1".repeat(32))));
        assert!(!valid_package_sha256(None));
        assert!(!valid_package_sha256(Some("abc123")));
        assert!(!valid_package_sha256(Some(&"g".repeat(64))));
    }

    #[test]
    fn normalizes_only_safe_relative_paths() {
        assert_eq!(
            normalize_relative(Path::new("lib/../bin/runtime")).unwrap(),
            PathBuf::from("bin/runtime")
        );
        assert!(normalize_relative(Path::new("../escape")).is_err());
        assert!(normalize_relative(Path::new("lib/../../escape")).is_err());
        assert!(normalize_relative(Path::new("/absolute")).is_err());
    }

    #[cfg(target_os = "linux")]
    mod linux {
        use std::ffi::{OsStr, OsString};
        use std::os::unix::fs::{PermissionsExt, symlink};

        use super::*;

        fn tool_available(tool: &str) -> bool {
            if Command::new(tool)
                .arg("--help")
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|status| status.success())
            {
                true
            } else {
                eprintln!("skipping test because {tool} is unavailable");
                false
            }
        }

        fn create_tar(source: &Path, archive: &Path) {
            let mut command = Command::new("tar");
            command
                .arg("--create")
                .arg("--file")
                .arg(archive)
                .arg("--directory")
                .arg(source)
                .arg(".");
            run(&mut command);
        }

        fn install(
            format: RedistributablePackageFormat,
            config: &RedistributablePlatformInfo,
            installer: &Path,
            install_dir: &Path,
            id: &str,
        ) -> Result<(), InstallError> {
            install_native_package(format, config, installer, install_dir, id, Platform::Linux)
        }

        #[test]
        fn installs_tar_and_atomically_replaces_existing_tree() {
            if !tool_available("tar") {
                return;
            }
            let temp = TestDir::new();
            let source = temp.path().join("source");
            let install_dir = temp.path().join("game");
            fs::create_dir_all(source.join("lib")).unwrap();
            fs::create_dir_all(source.join("bin")).unwrap();
            fs::create_dir_all(source.join("pkgconfig")).unwrap();
            fs::write(source.join("lib/libfoo.so"), "first").unwrap();
            fs::write(source.join("lib/old.so"), "old").unwrap();
            fs::write(source.join("bin/runtime"), "#!/bin/sh\n").unwrap();
            fs::write(source.join("pkgconfig/foo.pc"), "first").unwrap();
            fs::set_permissions(
                source.join("bin/runtime"),
                fs::Permissions::from_mode(0o755),
            )
            .unwrap();
            symlink("libfoo.so", source.join("lib/alias.so")).unwrap();

            let first = temp.path().join("first.tar");
            create_tar(&source, &first);
            install(
                RedistributablePackageFormat::Tar,
                &config("tar"),
                &first,
                &install_dir,
                "runtime",
            )
            .unwrap();

            let root = native_redistributable_root(&install_dir, "runtime");
            assert_eq!(
                fs::read_to_string(root.join("lib/libfoo.so")).unwrap(),
                "first"
            );
            assert_eq!(
                fs::read_link(root.join("lib/alias.so")).unwrap(),
                PathBuf::from("libfoo.so")
            );
            assert_eq!(
                fs::read_dir(native_redistributables_root(&install_dir))
                    .unwrap()
                    .count(),
                1
            );

            fs::write(source.join("lib/libfoo.so"), "second").unwrap();
            fs::remove_file(source.join("lib/old.so")).unwrap();
            fs::remove_file(source.join("lib/alias.so")).unwrap();
            let second = temp.path().join("second.tar");
            create_tar(&source, &second);
            install(
                RedistributablePackageFormat::Tar,
                &config("tar"),
                &second,
                &install_dir,
                "runtime",
            )
            .unwrap();

            assert_eq!(
                fs::read_to_string(root.join("lib/libfoo.so")).unwrap(),
                "second"
            );
            assert!(!root.join("lib/old.so").exists());
            assert!(!root.join("lib/alias.so").exists());
            assert_eq!(
                fs::read_dir(native_redistributables_root(&install_dir))
                    .unwrap()
                    .count(),
                1
            );
        }

        #[test]
        fn rejects_absolute_parent_hardlink_and_special_file_archives() {
            if !tool_available("tar") {
                return;
            }
            let temp = TestDir::new();
            let source = temp.path().join("source");
            fs::create_dir(&source).unwrap();
            let payload = source.join("payload");
            fs::write(&payload, "payload").unwrap();

            let absolute = temp.path().join("absolute.tar");
            let mut command = Command::new("tar");
            command
                .arg("--create")
                .arg("--file")
                .arg(&absolute)
                .arg("--absolute-names")
                .arg(&payload);
            run(&mut command);
            assert!(validate_archive_listing(&absolute).is_err());

            let parent = temp.path().join("parent.tar");
            let mut command = Command::new("tar");
            command
                .arg("--create")
                .arg("--file")
                .arg(&parent)
                .arg("--absolute-names")
                .arg("--transform=s|^payload|../payload|")
                .arg("--directory")
                .arg(&source)
                .arg("payload");
            run(&mut command);
            assert!(validate_archive_listing(&parent).is_err());

            fs::hard_link(&payload, source.join("hardlink")).unwrap();
            let hardlink = temp.path().join("hardlink.tar");
            let mut command = Command::new("tar");
            command
                .arg("--create")
                .arg("--file")
                .arg(&hardlink)
                .arg("--directory")
                .arg(&source)
                .arg("payload")
                .arg("hardlink");
            run(&mut command);
            assert!(validate_archive_listing(&hardlink).is_err());

            let fifo = source.join("fifo");
            let mut command = Command::new("mkfifo");
            command.arg(&fifo);
            run(&mut command);
            let special = temp.path().join("special.tar");
            let mut command = Command::new("tar");
            command
                .arg("--create")
                .arg("--file")
                .arg(&special)
                .arg("--directory")
                .arg(&source)
                .arg("fifo");
            run(&mut command);
            assert!(validate_archive_listing(&special).is_err());
        }

        #[test]
        fn rejects_symlink_escapes_and_cleans_staging() {
            if !tool_available("tar") {
                return;
            }
            let temp = TestDir::new();
            let source = temp.path().join("source");
            let install_dir = temp.path().join("game");
            fs::create_dir(&source).unwrap();
            symlink("../outside", source.join("escape")).unwrap();
            let archive = temp.path().join("escape.tar");
            create_tar(&source, &archive);

            assert!(
                install(
                    RedistributablePackageFormat::Tar,
                    &config("tar"),
                    &archive,
                    &install_dir,
                    "runtime",
                )
                .is_err()
            );
            assert!(!native_redistributable_root(&install_dir, "runtime").exists());
            assert_eq!(
                fs::read_dir(native_redistributables_root(&install_dir))
                    .unwrap()
                    .count(),
                0
            );
        }

        #[test]
        fn extracts_deb_without_running_maintainer_scripts() {
            if !tool_available("dpkg-deb") {
                return;
            }
            let temp = TestDir::new();
            let package = temp.path().join("package");
            let install_dir = temp.path().join("game");
            let marker = temp.path().join("postinst-ran");
            fs::create_dir_all(package.join("DEBIAN")).unwrap();
            fs::create_dir_all(package.join("opt/headwater-test/lib")).unwrap();
            fs::write(
                package.join("DEBIAN/control"),
                "Package: headwater-native-test\nVersion: 1.0\nArchitecture: all\nMaintainer: Test\nDescription: Test package\n",
            )
            .unwrap();
            fs::write(
                package.join("DEBIAN/postinst"),
                format!("#!/bin/sh\ntouch {}\n", marker.display()),
            )
            .unwrap();
            fs::set_permissions(
                package.join("DEBIAN/postinst"),
                fs::Permissions::from_mode(0o755),
            )
            .unwrap();
            fs::write(
                package.join("opt/headwater-test/lib/libfoo.so"),
                "deb payload",
            )
            .unwrap();

            let archive = temp.path().join("test.deb");
            let mut command = Command::new("dpkg-deb");
            command.arg("--build").arg(&package).arg(&archive);
            run(&mut command);
            install(
                RedistributablePackageFormat::Deb,
                &config("deb"),
                &archive,
                &install_dir,
                "runtime",
            )
            .unwrap();

            let root = native_redistributable_root(&install_dir, "runtime");
            assert_eq!(
                fs::read_to_string(root.join("opt/headwater-test/lib/libfoo.so")).unwrap(),
                "deb payload"
            );
            assert!(!marker.exists());
            assert!(!root.join("DEBIAN").exists());
        }

        #[test]
        fn extracts_rpm_payload() {
            if !tool_available("rpmbuild") || !tool_available("rpm2archive") {
                return;
            }
            let temp = TestDir::new();
            let topdir = temp.path().join("rpmbuild");
            for directory in ["BUILD", "RPMS", "SOURCES", "SPECS", "SRPMS"] {
                fs::create_dir_all(topdir.join(directory)).unwrap();
            }
            let spec = temp.path().join("test.spec");
            fs::write(
                &spec,
                "Name: headwater-native-test\nVersion: 1.0\nRelease: 1\nSummary: Test package\nLicense: MIT\nBuildArch: noarch\n%description\nTest package\n%install\nmkdir -p %{buildroot}/opt/headwater-test/lib\nprintf 'rpm payload' > %{buildroot}/opt/headwater-test/lib/libfoo.so\n%files\n/opt/headwater-test/lib/libfoo.so\n",
            )
            .unwrap();
            let mut command = Command::new("rpmbuild");
            command
                .arg("-bb")
                .arg("--define")
                .arg(format!("_topdir {}", topdir.display()))
                .arg(&spec);
            run(&mut command);

            let archive = topdir.join("RPMS/noarch/headwater-native-test-1.0-1.noarch.rpm");
            let install_dir = temp.path().join("game");
            install(
                RedistributablePackageFormat::Rpm,
                &config("rpm"),
                &archive,
                &install_dir,
                "runtime",
            )
            .unwrap();
            assert_eq!(
                fs::read_to_string(
                    native_redistributable_root(&install_dir, "runtime")
                        .join("opt/headwater-test/lib/libfoo.so")
                )
                .unwrap(),
                "rpm payload"
            );
        }

        #[test]
        fn copies_appimage_without_executing_it() {
            let temp = TestDir::new();
            let installer = temp.path().join("installer.AppImage");
            let install_dir = temp.path().join("game");
            fs::write(&installer, "not an executable test fixture").unwrap();
            fs::set_permissions(&installer, fs::Permissions::from_mode(0o644)).unwrap();

            install(
                RedistributablePackageFormat::AppImage,
                &config("appimage"),
                &installer,
                &install_dir,
                "runtime",
            )
            .unwrap();

            let application =
                native_redistributable_root(&install_dir, "runtime").join("application.AppImage");
            assert_eq!(
                fs::read(&application).unwrap(),
                b"not an executable test fixture"
            );
            assert_ne!(
                fs::metadata(application).unwrap().permissions().mode() & 0o111,
                0
            );
        }

        #[test]
        fn rejects_invalid_builtin_configuration_before_installing() {
            let temp = TestDir::new();
            let installer = temp.path().join("installer");
            let install_dir = temp.path().join("game");
            fs::write(&installer, "payload").unwrap();

            let mut missing_hash = config("appimage");
            missing_hash.sha256 = None;
            assert!(
                install(
                    RedistributablePackageFormat::AppImage,
                    &missing_hash,
                    &installer,
                    &install_dir,
                    "runtime",
                )
                .is_err()
            );

            let mut legacy_command = config("appimage");
            legacy_command.install_command = "sh {file}".into();
            assert!(
                install(
                    RedistributablePackageFormat::AppImage,
                    &legacy_command,
                    &installer,
                    &install_dir,
                    "runtime",
                )
                .is_err()
            );
            assert!(
                install(
                    RedistributablePackageFormat::AppImage,
                    &config("appimage"),
                    &installer,
                    &install_dir,
                    "..",
                )
                .is_err()
            );
            assert!(!native_redistributables_root(&install_dir).exists());
        }

        fn env_value(command: &Command, key: &str) -> Option<OsString> {
            command
                .get_envs()
                .find(|(candidate, _)| *candidate == OsStr::new(key))
                .and_then(|(_, value)| value.map(|value| value.to_os_string()))
        }

        fn env_paths(command: &Command, key: &str) -> Vec<PathBuf> {
            std::env::split_paths(&env_value(command, key).unwrap()).collect()
        }

        #[test]
        fn launch_environment_prepends_native_paths_and_preserves_overrides() {
            let temp = TestDir::new();
            let install_dir = temp.path().join("game");
            let root = native_redistributable_root(&install_dir, "runtime");
            fs::create_dir_all(root.join("lib")).unwrap();
            fs::create_dir_all(root.join("pkgconfig")).unwrap();
            fs::create_dir_all(root.join("bin")).unwrap();
            fs::write(root.join("lib/libfoo.so"), "library").unwrap();
            fs::write(root.join("pkgconfig/foo.pc"), "package").unwrap();
            fs::write(root.join("bin/runtime"), "#!/bin/sh\n").unwrap();
            fs::set_permissions(root.join("bin/runtime"), fs::Permissions::from_mode(0o755))
                .unwrap();

            let mut command = Command::new("sh");
            command
                .env("LD_LIBRARY_PATH", "/handler/lib")
                .env("PKG_CONFIG_PATH", "/handler/pkgconfig")
                .env("PATH", "/handler/bin");
            apply_native_launch_environment(&mut command, Platform::Linux, &install_dir);

            assert_eq!(
                env_paths(&command, "LD_LIBRARY_PATH"),
                vec![root.join("lib"), PathBuf::from("/handler/lib")]
            );
            assert_eq!(
                env_paths(&command, "PKG_CONFIG_PATH"),
                vec![root.join("pkgconfig"), PathBuf::from("/handler/pkgconfig")]
            );
            assert_eq!(
                env_paths(&command, "PATH"),
                vec![root.join("bin"), PathBuf::from("/handler/bin")]
            );
            assert_eq!(
                env_value(&command, "HEADWATER_REDIST_ROOT"),
                Some(native_redistributables_root(&install_dir).into_os_string())
            );

            let mut removed = Command::new("sh");
            removed.env_remove("LD_LIBRARY_PATH");
            apply_native_launch_environment(&mut removed, Platform::Linux, &install_dir);
            assert_eq!(
                env_paths(&removed, "LD_LIBRARY_PATH"),
                vec![root.join("lib")]
            );
        }
    }
}
