use std::path::{Path, PathBuf};

use database::{
    Database, DownloadableMetadata, GameDownloadStatus, GameVersion, SetupConfiguration,
    SetupState, SetupStatus, borrow_db_checked, borrow_db_mut_checked, db::DATA_ROOT_DIR,
    models::data::InstalledGameType, platform::Platform,
};
use log::{error, info};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter as _};
use tokio::sync::Mutex;

use crate::{
    command_executor::{
        CommandContext, CommandOperation, CommandSpec, execute_command, platform_name,
    },
    library::push_game_update,
    post_install::PostInstallManager,
    redistributables::RedistributableManager,
    state::GameStatusManager,
};

static RUN_LOCK: Mutex<()> = Mutex::const_new(());

#[derive(Debug)]
pub struct SetupError(String);

impl SetupError {
    fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

impl std::fmt::Display for SetupError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for SetupError {}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingSetup {
    pub setup_id: String,
    pub command: String,
    pub platform: Platform,
    pub host_platform: Platform,
    pub install_mode: String,
    pub position: usize,
    pub fingerprint: String,
    pub last_error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupRunReport {
    pub results: Vec<SetupResult>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupResult {
    pub setup_id: String,
    pub success: bool,
    pub error: Option<String>,
}

pub struct SetupManager {
    app_handle: AppHandle,
}

impl SetupManager {
    pub fn new(app_handle: AppHandle) -> Self {
        Self { app_handle }
    }

    pub fn pending_for_game(game_id: &str) -> Result<Vec<PendingSetup>, SetupError> {
        let database = borrow_db_checked();
        let meta = database
            .applications
            .installed_game_version
            .get(game_id)
            .ok_or_else(|| SetupError::new("game is not installed"))?;
        let version = database
            .applications
            .game_versions
            .get(&meta.version)
            .ok_or_else(|| SetupError::new("game version is unavailable"))?;
        Ok(pending_setups(
            &database,
            game_id,
            version,
            meta.target_platform,
        ))
    }

    pub fn required_satisfied(
        game_id: &str,
        version: &GameVersion,
        target_platform: Platform,
    ) -> bool {
        let database = borrow_db_checked();
        Self::required_satisfied_with_database(&database, game_id, version, target_platform)
    }

    pub fn required_satisfied_with_database(
        database: &Database,
        game_id: &str,
        version: &GameVersion,
        target_platform: Platform,
    ) -> bool {
        pending_setups(database, game_id, version, target_platform).is_empty()
    }

    pub async fn run_pending_for_game(&self, game_id: &str) -> Result<SetupRunReport, SetupError> {
        let _guard = RUN_LOCK.lock().await;
        let (meta, version, install_dir) = game_context(game_id)?;
        let pending = {
            let database = borrow_db_checked();
            pending_setups(&database, game_id, &version, meta.target_platform)
        };
        if pending.is_empty() {
            return Err(SetupError::new("no pending setup installers"));
        }

        let report = self.run_chain(&meta, &install_dir, &version, pending).await;
        self.refresh_status(&meta, &version, &install_dir)?;
        Ok(report)
    }

    async fn run_chain(
        &self,
        meta: &DownloadableMetadata,
        install_dir: &Path,
        version: &GameVersion,
        setups: Vec<PendingSetup>,
    ) -> SetupRunReport {
        let proton_path = borrow_db_checked().applications.default_proton_path.clone();
        let mut results = Vec::new();

        for pending in setups {
            let Some(setup) = version
                .setups
                .iter()
                .find(|setup| setup_fingerprint(&version.version_id, setup) == pending.fingerprint)
            else {
                continue;
            };
            info!(
                "running setup installer {} for game {}",
                pending.setup_id, meta.id
            );
            let result = execute_setup(
                setup,
                &meta.id,
                &version.version_id,
                meta.target_platform,
                install_dir,
                proton_path.as_deref(),
                &DATA_ROOT_DIR.join("logs"),
            );
            let success = result.is_ok();
            let error = result.err();
            if let Some(reason) = &error {
                error!(
                    "setup installer {} failed for game {}: {}",
                    pending.setup_id, meta.id, reason
                );
            }
            {
                let mut database = borrow_db_mut_checked();
                record_result(
                    &mut database,
                    &meta.id,
                    &version.version_id,
                    setup,
                    pending.fingerprint,
                    error.clone(),
                );
            }
            results.push(SetupResult {
                setup_id: pending.setup_id,
                success,
                error,
            });
            if !success {
                break;
            }
        }

        SetupRunReport { results }
    }

    fn refresh_status(
        &self,
        meta: &DownloadableMetadata,
        version: &GameVersion,
        install_dir: &Path,
    ) -> Result<(), SetupError> {
        let install_type = {
            let database = borrow_db_checked();
            compute_install_type(&database, &meta.id, version, meta.target_platform)
        };

        {
            let mut database = borrow_db_mut_checked();
            let update_available = match database.applications.game_statuses.get(&meta.id) {
                Some(GameDownloadStatus::Installed {
                    update_available, ..
                }) => *update_available,
                _ => false,
            };
            let status = GameDownloadStatus::Installed {
                version_id: meta.version.clone(),
                install_dir: install_dir.to_string_lossy().into_owned(),
                install_type,
                update_available,
            };
            database
                .applications
                .game_statuses
                .insert(meta.id.clone(), status);
        }
        let state = {
            let database = borrow_db_checked();
            GameStatusManager::fetch_state(&meta.id, &database)
        };
        push_game_update(&self.app_handle, &meta.id, Some(version.clone()), state);
        let _ = self.app_handle.emit("update_library", ());
        Ok(())
    }
}

pub fn compute_install_type(
    database: &Database,
    game_id: &str,
    version: &GameVersion,
    target_platform: Platform,
) -> InstalledGameType {
    let setups_satisfied =
        SetupManager::required_satisfied_with_database(database, game_id, version, target_platform);
    let redistributables_satisfied = RedistributableManager::all_required_installed_with_database(
        database,
        game_id,
        &version.redistributables,
        target_platform,
    );
    let post_install_satisfied = PostInstallManager::required_satisfied_with_database(
        database,
        game_id,
        version,
        target_platform,
    );

    if setups_satisfied && redistributables_satisfied && post_install_satisfied {
        InstalledGameType::Installed
    } else {
        InstalledGameType::SetupRequired
    }
}

fn game_context(game_id: &str) -> Result<(DownloadableMetadata, GameVersion, PathBuf), SetupError> {
    let database = borrow_db_checked();
    let meta = database
        .applications
        .installed_game_version
        .get(game_id)
        .cloned()
        .ok_or_else(|| SetupError::new("game is not installed"))?;
    let install_dir = match database.applications.game_statuses.get(game_id) {
        Some(GameDownloadStatus::Installed { install_dir, .. }) => PathBuf::from(install_dir),
        _ => return Err(SetupError::new("game installation is unavailable")),
    };
    let version = database
        .applications
        .game_versions
        .get(&meta.version)
        .cloned()
        .ok_or_else(|| SetupError::new("game version is unavailable"))?;
    Ok((meta, version, install_dir))
}

pub fn pending_setups(
    database: &Database,
    game_id: &str,
    version: &GameVersion,
    target_platform: Platform,
) -> Vec<PendingSetup> {
    let states = database
        .applications
        .setup_states
        .get(game_id)
        .cloned()
        .unwrap_or_default();
    let mut setups = version
        .setups
        .iter()
        .filter(|setup| setup.platform == target_platform && setup.host_platform == Platform::HOST)
        .collect::<Vec<_>>();
    setups.sort_by_key(|setup| setup.position);

    setups
        .into_iter()
        .filter_map(|setup| {
            let fingerprint = setup_fingerprint(&version.version_id, setup);
            let state = states
                .iter()
                .find(|state| {
                    state.version_id == version.version_id && state.fingerprint == fingerprint
                })
                .cloned();
            if state
                .as_ref()
                .is_some_and(|state| matches!(state.status, SetupStatus::Completed))
            {
                return None;
            }
            let last_error = state.and_then(|state| match state.status {
                SetupStatus::Failed { reason } => Some(reason),
                SetupStatus::Completed => None,
            });
            Some(PendingSetup {
                setup_id: setup.setup_id.clone(),
                command: setup.command.clone(),
                platform: setup.platform,
                host_platform: setup.host_platform,
                install_mode: effective_install_mode(setup),
                position: setup.position,
                fingerprint,
                last_error,
            })
        })
        .collect()
}

pub fn effective_install_mode(setup: &SetupConfiguration) -> String {
    if !setup.install_mode.is_empty() {
        return setup.install_mode.clone();
    }
    // Versions imported before install modes were introduced ran Windows
    // setups through Proton on Linux and natively everywhere else.
    if setup.platform == Platform::Windows && Platform::HOST == Platform::Linux {
        "ProtonPrefix".into()
    } else {
        "Native".into()
    }
}

pub fn setup_fingerprint(version_id: &str, setup: &SetupConfiguration) -> String {
    let payload = serde_json::json!({
        "versionId": version_id,
        "setupId": setup.setup_id,
        "command": setup.command,
        "platform": platform_name(setup.platform),
        "hostPlatform": platform_name(setup.host_platform),
        "installMode": effective_install_mode(setup),
        "position": setup.position,
    });
    hex::encode(Sha256::digest(
        serde_json::to_vec(&payload).expect("setup fingerprint serialization"),
    ))
}

fn record_result(
    database: &mut Database,
    game_id: &str,
    version_id: &str,
    setup: &SetupConfiguration,
    fingerprint: String,
    error: Option<String>,
) {
    let state = SetupState {
        setup_id: setup.setup_id.clone(),
        version_id: version_id.to_owned(),
        fingerprint: fingerprint.clone(),
        status: match error {
            Some(reason) => SetupStatus::Failed { reason },
            None => SetupStatus::Completed,
        },
    };
    let states = database
        .applications
        .setup_states
        .entry(game_id.to_owned())
        .or_default();
    if let Some(existing) = states
        .iter_mut()
        .find(|existing| existing.fingerprint == fingerprint)
    {
        *existing = state;
    } else {
        states.push(state);
    }
}

fn execute_setup(
    setup: &SetupConfiguration,
    game_id: &str,
    version_id: &str,
    target_platform: Platform,
    install_dir: &Path,
    proton_path: Option<&str>,
    log_root: &Path,
) -> Result<(), String> {
    let fingerprint = setup_fingerprint(version_id, setup);
    let install_mode = effective_install_mode(setup);
    execute_command(
        &CommandSpec {
            command: &setup.command,
            platform: setup.platform,
            host_platform: setup.host_platform,
            install_mode: &install_mode,
        },
        &CommandContext {
            operation: CommandOperation::Setup,
            command_id: &setup.setup_id,
            game_id,
            version_id,
            target_platform,
            install_dir,
        },
        proton_path,
        log_root,
        &fingerprint,
    )
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use database::{
        DatabaseApplications,
        models::data::{PostInstallScript, UserConfiguration},
    };

    use super::*;

    fn setup(id: &str, command: &str, position: usize) -> SetupConfiguration {
        SetupConfiguration {
            setup_id: id.into(),
            command: command.into(),
            platform: Platform::Linux,
            host_platform: Platform::Linux,
            install_mode: "Native".into(),
            position,
        }
    }

    fn version(setups: Vec<SetupConfiguration>) -> GameVersion {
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
            setups,
            redistributables: Vec::new(),
            post_install_scripts: Vec::<PostInstallScript>::new(),
            uninstall_configurations: Vec::new(),
        }
    }

    fn database_with_states(states: Vec<SetupState>) -> Database {
        Database {
            applications: DatabaseApplications {
                setup_states: HashMap::from([("game".into(), states)]),
                ..Default::default()
            },
            ..Default::default()
        }
    }

    #[test]
    fn fingerprint_changes_with_setup_contents() {
        let original = setup("setup", "exit 0", 0);
        let changed = setup("setup", "exit 1", 0);

        assert_eq!(
            setup_fingerprint("version", &original),
            setup_fingerprint("version", &original)
        );
        assert_ne!(
            setup_fingerprint("version", &original),
            setup_fingerprint("version", &changed)
        );
    }

    #[test]
    fn legacy_setups_default_to_host_platform_and_inferred_mode() {
        let legacy: SetupConfiguration =
            serde_json::from_str(r#"{ "command": "setup.exe", "platform": "Windows" }"#).unwrap();

        assert_eq!(legacy.host_platform, Platform::HOST);
        assert_eq!(legacy.setup_id, "");
        assert_eq!(legacy.position, 0);
        let expected = if Platform::HOST == Platform::Linux {
            "ProtonPrefix"
        } else {
            "Native"
        };
        assert_eq!(effective_install_mode(&legacy), expected);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn pending_setups_filter_platform_host_and_completed_fingerprints() {
        let completed = setup("completed", "exit 0", 0);
        let pending_setup = setup("pending", "exit 0", 1);
        let mut wrong_host = setup("wrong-host", "exit 0", 2);
        wrong_host.host_platform = Platform::Windows;
        let mut wrong_target = setup("wrong-target", "exit 0", 3);
        wrong_target.platform = Platform::Windows;
        wrong_target.host_platform = Platform::Linux;
        let mut apk = setup("apk", "base.apk", 4);
        apk.platform = Platform::Android;
        apk.host_platform = Platform::Android;
        apk.install_mode = "Apk".into();
        let version = version(vec![
            completed.clone(),
            pending_setup.clone(),
            wrong_host,
            wrong_target.clone(),
            apk,
        ]);
        let fingerprint = setup_fingerprint(&version.version_id, &completed);
        let mut database = database_with_states(vec![SetupState {
            setup_id: completed.setup_id.clone(),
            version_id: version.version_id.clone(),
            fingerprint,
            status: SetupStatus::Completed,
        }]);

        let pending = pending_setups(&database, "game", &version, Platform::Linux);
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].setup_id, pending_setup.setup_id);

        database.applications.setup_states.clear();
        let windows_setups = pending_setups(&database, "game", &version, Platform::Windows);
        assert_eq!(windows_setups.len(), 1);
        assert_eq!(windows_setups[0].setup_id, wrong_target.setup_id);

        let android_setups = pending_setups(&database, "game", &version, Platform::Android);
        assert!(
            android_setups.is_empty(),
            "APK installers are handled by Android clients, not the desktop client"
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn pending_setups_are_ordered_by_position() {
        let first = setup("first", "exit 0", 0);
        let second = setup("second", "exit 0", 1);
        let third = setup("third", "exit 0", 2);
        let version = version(vec![third, first.clone(), second.clone()]);
        let database = database_with_states(vec![]);

        let pending = pending_setups(&database, "game", &version, Platform::Linux);
        let ids = pending
            .iter()
            .map(|setup| setup.setup_id.as_str())
            .collect::<Vec<_>>();
        assert_eq!(ids, vec!["first", "second", "third"]);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn native_execution_runs_in_install_directory() {
        let root = std::env::temp_dir().join(format!("headwater-setup-{}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game");
        let log_root = root.join("logs");
        std::fs::create_dir_all(&install_dir).unwrap();
        std::fs::write(install_dir.join("marker.txt"), "ready").unwrap();
        let setup = setup(
            "setup",
            "test -f marker.txt && test \"$HEADWATER_GAME_ID\" = game && test \"$HEADWATER_SETUP_ID\" = setup",
            0,
        );

        execute_setup(
            &setup,
            "game",
            "version",
            Platform::Linux,
            &install_dir,
            None,
            &log_root,
        )
        .unwrap();

        let log_dir = log_root.join("game");
        assert_eq!(std::fs::read_dir(log_dir).unwrap().count(), 1);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn native_execution_reports_failed_exit_status() {
        let root = std::env::temp_dir().join(format!("headwater-setup-{}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game");
        std::fs::create_dir_all(&install_dir).unwrap();
        let setup = setup("setup", "exit 7", 0);

        let error = execute_setup(
            &setup,
            "game",
            "version",
            Platform::Linux,
            &install_dir,
            None,
            &root.join("logs"),
        )
        .unwrap_err();

        assert!(error.contains('7'), "{error}");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn compute_install_type_requires_all_setups_completed() {
        let first = setup("first", "exit 0", 0);
        let second = setup("second", "exit 0", 1);
        let version = version(vec![first.clone(), second.clone()]);
        let mut database = database_with_states(vec![]);

        assert!(matches!(
            compute_install_type(&database, "game", &version, Platform::Linux),
            InstalledGameType::SetupRequired
        ));

        for setup in [&first, &second] {
            let fingerprint = setup_fingerprint(&version.version_id, setup);
            record_result(
                &mut database,
                "game",
                &version.version_id,
                setup,
                fingerprint,
                None,
            );
        }
        assert!(matches!(
            compute_install_type(&database, "game", &version, Platform::Linux),
            InstalledGameType::Installed
        ));
    }
}
