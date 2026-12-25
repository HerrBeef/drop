use std::{io::ErrorKind, path::PathBuf, sync::Mutex, thread::spawn};

use database::{
    DownloadableMetadata, GameDownloadStatus, GameVersion, UninstallConfiguration,
    borrow_db_checked, borrow_db_mut_checked, db::DATA_ROOT_DIR,
    models::data::ApplicationTransientStatus, platform::Platform,
};
use log::{debug, error};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::AppHandle;
use utils::app_emit;

use crate::{
    command_executor::{
        CommandContext, CommandOperation, CommandSpec, execute_command, platform_name,
    },
    library::push_game_update,
    state::GameStatusManager,
};

static RUN_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UninstallErrorKind {
    InvalidState,
    ConfirmationRequired,
    UninstallerFailed,
    DeletionFailed,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UninstallError {
    pub kind: UninstallErrorKind,
    pub message: String,
}

impl UninstallError {
    fn new(kind: UninstallErrorKind, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
        }
    }

    fn invalid(message: impl Into<String>) -> Self {
        Self::new(UninstallErrorKind::InvalidState, message)
    }
}

impl std::fmt::Display for UninstallError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.message)
    }
}

impl std::error::Error for UninstallError {}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingUninstallConfiguration {
    pub uninstall_id: String,
    pub command: String,
    pub platform: Platform,
    pub host_platform: Platform,
    pub install_mode: String,
    pub fingerprint: String,
}

struct UninstallContext {
    meta: DownloadableMetadata,
    install_dir: PathBuf,
    review: Option<PendingUninstallConfiguration>,
}

pub fn pending_for_game(
    game_id: &str,
) -> Result<Option<PendingUninstallConfiguration>, UninstallError> {
    Ok(game_context(game_id, true)?.review)
}

pub async fn uninstall(
    game_id: String,
    run_uninstaller: bool,
    expected_fingerprint: Option<String>,
    app_handle: AppHandle,
) -> Result<(), UninstallError> {
    tokio::task::spawn_blocking(move || {
        uninstall_blocking(
            &game_id,
            run_uninstaller,
            expected_fingerprint.as_deref(),
            &app_handle,
        )
    })
    .await
    .map_err(|error| UninstallError::invalid(format!("uninstall task failed: {error}")))?
}

pub fn uninstall_game_logic(meta: DownloadableMetadata, app_handle: &AppHandle) {
    debug!(
        "triggered automatic deletion-only uninstall for {}",
        meta.id
    );
    let game_id = meta.id.clone();
    let app_handle = app_handle.clone();
    spawn(move || {
        if let Err(error) = uninstall_blocking(&game_id, false, None, &app_handle) {
            error!("automatic uninstall failed for {game_id}: {error}");
        }
    });
}

fn uninstall_blocking(
    game_id: &str,
    run_uninstaller: bool,
    expected_fingerprint: Option<&str>,
    app_handle: &AppHandle,
) -> Result<(), UninstallError> {
    let _guard = RUN_LOCK
        .lock()
        .map_err(|_| UninstallError::invalid("uninstall lock is unavailable"))?;
    let context = game_context(game_id, run_uninstaller)?;
    let proton_path = borrow_db_checked().applications.default_proton_path.clone();
    let log_root = DATA_ROOT_DIR.join("logs");
    set_uninstalling(&context.meta, app_handle);

    let result = run_transaction(
        context.review.as_ref(),
        run_uninstaller,
        expected_fingerprint,
        || execute_review(&context, proton_path.as_deref(), &log_root),
        || std::fs::remove_dir_all(&context.install_dir),
        || complete_uninstall(&context.meta, app_handle),
    );

    if let Err(error) = &result {
        error!("uninstall failed for {game_id}: {error}");
        preserve_installed_state(&context.meta, app_handle);
    }
    result
}

fn game_context(game_id: &str, include_review: bool) -> Result<UninstallContext, UninstallError> {
    let database = borrow_db_checked();
    let meta = database
        .applications
        .installed_game_version
        .get(game_id)
        .cloned()
        .ok_or_else(|| UninstallError::invalid("game is not installed"))?;
    let install_dir = match database.applications.game_statuses.get(game_id) {
        Some(GameDownloadStatus::Installed { install_dir, .. }) => PathBuf::from(install_dir),
        _ => {
            return Err(UninstallError::invalid("game installation is unavailable"));
        }
    };
    let review = if include_review {
        let version = database
            .applications
            .game_versions
            .get(&meta.version)
            .ok_or_else(|| UninstallError::invalid("game version is unavailable"))?;
        uninstall_review(version, meta.target_platform)
    } else {
        None
    };
    Ok(UninstallContext {
        meta,
        install_dir,
        review,
    })
}

fn uninstall_review(
    version: &GameVersion,
    target_platform: Platform,
) -> Option<PendingUninstallConfiguration> {
    version
        .uninstall_configurations
        .iter()
        .find(|configuration| {
            configuration.platform == target_platform
                && configuration.host_platform == Platform::HOST
        })
        .map(|configuration| PendingUninstallConfiguration {
            uninstall_id: configuration.uninstall_id.clone(),
            command: configuration.command.clone(),
            platform: configuration.platform,
            host_platform: configuration.host_platform,
            install_mode: configuration.install_mode.clone(),
            fingerprint: uninstall_fingerprint(&version.version_id, configuration),
        })
}

fn uninstall_fingerprint(version_id: &str, configuration: &UninstallConfiguration) -> String {
    let payload = serde_json::json!({
        "versionId": version_id,
        "uninstallId": configuration.uninstall_id,
        "command": configuration.command,
        "platform": platform_name(configuration.platform),
        "hostPlatform": platform_name(configuration.host_platform),
        "installMode": configuration.install_mode,
    });
    hex::encode(Sha256::digest(
        serde_json::to_vec(&payload).expect("uninstall fingerprint serialization"),
    ))
}

fn execute_review(
    context: &UninstallContext,
    proton_path: Option<&str>,
    log_root: &std::path::Path,
) -> Result<(), String> {
    let review = context
        .review
        .as_ref()
        .ok_or_else(|| "no uninstaller is configured for this platform".to_owned())?;
    execute_command(
        &CommandSpec {
            command: &review.command,
            platform: review.platform,
            host_platform: review.host_platform,
            install_mode: &review.install_mode,
        },
        &CommandContext {
            operation: CommandOperation::Uninstall,
            command_id: &review.uninstall_id,
            game_id: &context.meta.id,
            version_id: &context.meta.version,
            target_platform: context.meta.target_platform,
            install_dir: &context.install_dir,
        },
        proton_path,
        log_root,
        &review.fingerprint,
    )
}

fn run_transaction(
    review: Option<&PendingUninstallConfiguration>,
    run_uninstaller: bool,
    expected_fingerprint: Option<&str>,
    execute: impl FnOnce() -> Result<(), String>,
    delete: impl FnOnce() -> std::io::Result<()>,
    commit: impl FnOnce(),
) -> Result<(), UninstallError> {
    if run_uninstaller {
        let review = review.ok_or_else(|| {
            UninstallError::invalid("no uninstaller is configured for this platform")
        })?;
        if expected_fingerprint != Some(review.fingerprint.as_str()) {
            return Err(UninstallError::new(
                UninstallErrorKind::ConfirmationRequired,
                "the uninstaller changed after review; fetch and review it again",
            ));
        }
        execute()
            .map_err(|reason| UninstallError::new(UninstallErrorKind::UninstallerFailed, reason))?;
    }

    if let Err(error) = delete()
        && error.kind() != ErrorKind::NotFound
    {
        return Err(UninstallError::new(
            UninstallErrorKind::DeletionFailed,
            format!("failed to delete Headwater files: {error}"),
        ));
    }
    commit();
    Ok(())
}

fn set_uninstalling(meta: &DownloadableMetadata, app_handle: &AppHandle) {
    let state = {
        let mut database = borrow_db_mut_checked();
        database
            .applications
            .transient_statuses
            .insert(meta.clone(), ApplicationTransientStatus::Uninstalling {});
        GameStatusManager::fetch_state(&meta.id, &database)
    };
    push_game_update(app_handle, &meta.id, None, state);
}

fn preserve_installed_state(meta: &DownloadableMetadata, app_handle: &AppHandle) {
    let state = {
        let mut database = borrow_db_mut_checked();
        database.applications.transient_statuses.remove(meta);
        GameStatusManager::fetch_state(&meta.id, &database)
    };
    push_game_update(app_handle, &meta.id, None, state);
    app_emit!(app_handle, "update_library", ());
}

fn complete_uninstall(meta: &DownloadableMetadata, app_handle: &AppHandle) {
    let state = {
        let mut database = borrow_db_mut_checked();
        database.applications.transient_statuses.remove(meta);
        database
            .applications
            .installed_game_version
            .remove(&meta.id);
        database.applications.post_install_scripts.remove(&meta.id);
        database
            .applications
            .game_statuses
            .insert(meta.id.clone(), GameDownloadStatus::Remote {});
        GameStatusManager::fetch_state(&meta.id, &database)
    };
    push_game_update(app_handle, &meta.id, None, state);
    debug!("uninstalled game id {}", meta.id);
    app_emit!(app_handle, "update_library", ());
}

#[cfg(test)]
mod tests {
    use std::cell::Cell;

    use database::models::data::UserConfiguration;

    use super::*;

    fn review() -> PendingUninstallConfiguration {
        PendingUninstallConfiguration {
            uninstall_id: "uninstall-1".into(),
            command: "exit 0".into(),
            platform: Platform::Linux,
            host_platform: Platform::Linux,
            install_mode: "Native".into(),
            fingerprint: "fingerprint".into(),
        }
    }

    fn configuration() -> UninstallConfiguration {
        UninstallConfiguration {
            uninstall_id: "uninstall-1".into(),
            command: "exit 0".into(),
            platform: Platform::Linux,
            host_platform: Platform::Linux,
            install_mode: "Native".into(),
        }
    }

    fn version_with(configurations: Vec<UninstallConfiguration>) -> GameVersion {
        GameVersion {
            game_id: "game".into(),
            version_id: "version".into(),
            display_name: None,
            version_path: String::new(),
            only_setup: false,
            version_index: 0,
            delta: false,
            user_configuration: UserConfiguration::default(),
            launches: Vec::new(),
            setups: Vec::new(),
            redistributables: Vec::new(),
            post_install_scripts: Vec::new(),
            uninstall_configurations: configurations,
        }
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn review_selects_target_and_host_and_fingerprints_command() {
        let configuration = configuration();
        let version = version_with(vec![configuration.clone()]);
        let review = uninstall_review(&version, Platform::Linux).unwrap();

        assert_eq!(review.uninstall_id, configuration.uninstall_id);
        assert_eq!(
            review.fingerprint,
            uninstall_fingerprint(&version.version_id, &configuration)
        );

        let mut changed = configuration.clone();
        changed.command = "exit 1".into();
        assert_ne!(
            review.fingerprint,
            uninstall_fingerprint(&version.version_id, &changed)
        );

        let mut wrong_host = configuration;
        wrong_host.host_platform = Platform::Windows;
        assert!(uninstall_review(&version_with(vec![wrong_host]), Platform::Linux).is_none());
    }

    #[test]
    fn transaction_runs_command_before_deletion_and_commit() {
        let calls = std::cell::RefCell::new(Vec::new());
        let review = review();

        run_transaction(
            Some(&review),
            true,
            Some(&review.fingerprint),
            || {
                calls.borrow_mut().push("command");
                Ok(())
            },
            || {
                calls.borrow_mut().push("delete");
                Ok(())
            },
            || calls.borrow_mut().push("commit"),
        )
        .unwrap();

        assert_eq!(calls.into_inner(), ["command", "delete", "commit"]);
    }

    #[test]
    fn uninstaller_failure_preserves_files_and_metadata() {
        let root =
            std::env::temp_dir().join(format!("headwater-uninstall-{}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game");
        std::fs::create_dir_all(&install_dir).unwrap();
        let metadata_cleared = Cell::new(false);
        let review = review();

        let error = run_transaction(
            Some(&review),
            true,
            Some(&review.fingerprint),
            || Err("exit code 7".into()),
            || std::fs::remove_dir_all(&install_dir),
            || metadata_cleared.set(true),
        )
        .unwrap_err();

        assert_eq!(error.kind, UninstallErrorKind::UninstallerFailed);
        assert!(install_dir.exists());
        assert!(!metadata_cleared.get());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn deletion_failure_preserves_metadata() {
        let metadata_cleared = Cell::new(false);
        let review = review();

        let error = run_transaction(
            Some(&review),
            true,
            Some(&review.fingerprint),
            || Ok(()),
            || Err(std::io::Error::other("permission denied")),
            || metadata_cleared.set(true),
        )
        .unwrap_err();

        assert_eq!(error.kind, UninstallErrorKind::DeletionFailed);
        assert!(!metadata_cleared.get());
    }

    #[test]
    fn delete_only_skips_publisher_command() {
        let command_ran = Cell::new(false);
        let metadata_cleared = Cell::new(false);
        let review = review();

        run_transaction(
            Some(&review),
            false,
            None,
            || {
                command_ran.set(true);
                Ok(())
            },
            || Ok(()),
            || metadata_cleared.set(true),
        )
        .unwrap();

        assert!(!command_ran.get());
        assert!(metadata_cleared.get());
    }

    #[test]
    fn automatic_cleanup_never_executes_configured_uninstaller() {
        let command_ran = Cell::new(false);
        let review = review();

        run_transaction(
            Some(&review),
            false,
            None,
            || {
                command_ran.set(true);
                Ok(())
            },
            || Ok(()),
            || {},
        )
        .unwrap();

        assert!(!command_ran.get());
    }

    #[test]
    fn missing_install_directory_is_success() {
        let missing = std::env::temp_dir().join(format!(
            "headwater-missing-uninstall-{}",
            uuid::Uuid::new_v4()
        ));
        let metadata_cleared = Cell::new(false);

        run_transaction(
            None,
            false,
            None,
            || Ok(()),
            || std::fs::remove_dir_all(missing),
            || metadata_cleared.set(true),
        )
        .unwrap();

        assert!(metadata_cleared.get());
    }

    #[test]
    fn changed_fingerprint_requires_new_review() {
        let command_ran = Cell::new(false);
        let metadata_cleared = Cell::new(false);
        let review = review();

        let error = run_transaction(
            Some(&review),
            true,
            Some("old-fingerprint"),
            || {
                command_ran.set(true);
                Ok(())
            },
            || Ok(()),
            || metadata_cleared.set(true),
        )
        .unwrap_err();

        assert_eq!(error.kind, UninstallErrorKind::ConfirmationRequired);
        assert!(!command_ran.get());
        assert!(!metadata_cleared.get());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn native_uninstaller_supports_paths_with_spaces() {
        let root =
            std::env::temp_dir().join(format!("headwater uninstall {}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game with spaces");
        std::fs::create_dir_all(&install_dir).unwrap();
        std::fs::write(install_dir.join("marker.txt"), "ready").unwrap();
        let mut review = review();
        review.command =
            "test -f marker.txt && printf '%s' \"$HEADWATER_UNINSTALL_ID\" > ../uninstall-marker.txt"
                .into();

        run_transaction(
            Some(&review),
            true,
            Some(&review.fingerprint),
            || {
                execute_command(
                    &CommandSpec {
                        command: &review.command,
                        platform: review.platform,
                        host_platform: review.host_platform,
                        install_mode: &review.install_mode,
                    },
                    &CommandContext {
                        operation: CommandOperation::Uninstall,
                        command_id: &review.uninstall_id,
                        game_id: "game",
                        version_id: "version",
                        target_platform: Platform::Linux,
                        install_dir: &install_dir,
                    },
                    None,
                    &root.join("logs"),
                    &review.fingerprint,
                )
            },
            || std::fs::remove_dir_all(&install_dir),
            || {},
        )
        .unwrap();

        assert_eq!(
            std::fs::read_to_string(root.join("uninstall-marker.txt")).unwrap(),
            "uninstall-1"
        );
        assert!(!install_dir.exists());
        std::fs::remove_dir_all(root).unwrap();
    }
}
