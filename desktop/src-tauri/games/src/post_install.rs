use std::path::{Path, PathBuf};

use database::{
    Database, DownloadableMetadata, GameDownloadStatus, GameVersion, PostInstallBehavior,
    PostInstallScript, PostInstallScriptState, PostInstallScriptStatus, borrow_db_checked,
    borrow_db_mut_checked, db::DATA_ROOT_DIR, models::data::InstalledGameType, platform::Platform,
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
    redistributables::RedistributableManager,
    state::GameStatusManager,
};

static RUN_LOCK: Mutex<()> = Mutex::const_new(());

#[derive(Debug)]
pub struct PostInstallError(String);

impl PostInstallError {
    fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

impl std::fmt::Display for PostInstallError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl std::error::Error for PostInstallError {}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingPostInstallScript {
    pub script_id: String,
    pub command: String,
    pub platform: Platform,
    pub host_platform: Platform,
    pub install_mode: String,
    pub position: usize,
    pub required: bool,
    pub fingerprint: String,
    pub last_error: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostInstallRunReport {
    pub results: Vec<PostInstallScriptResult>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostInstallScriptResult {
    pub script_id: String,
    pub success: bool,
    pub error: Option<String>,
}

pub struct PostInstallManager {
    app_handle: AppHandle,
}

impl PostInstallManager {
    pub fn new(app_handle: AppHandle) -> Self {
        Self { app_handle }
    }

    pub fn pending_for_game(
        game_id: &str,
    ) -> Result<Vec<PendingPostInstallScript>, PostInstallError> {
        let database = borrow_db_checked();
        let meta = database
            .applications
            .installed_game_version
            .get(game_id)
            .ok_or_else(|| PostInstallError::new("game is not installed"))?;
        let version = database
            .applications
            .game_versions
            .get(&meta.version)
            .ok_or_else(|| PostInstallError::new("game version is unavailable"))?;
        Ok(pending_scripts(
            &database,
            game_id,
            version,
            meta.target_platform,
        ))
    }

    pub fn refresh_game_status(
        game_id: &str,
        app_handle: &AppHandle,
    ) -> Result<(), PostInstallError> {
        let (meta, version, install_dir) = game_context(game_id)?;
        Self::new(app_handle.clone()).refresh_status(&meta, &version, &install_dir)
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
        pending_scripts(database, game_id, version, target_platform)
            .iter()
            .all(|script| !script.required)
    }

    pub async fn process_for_game(
        &self,
        meta: &DownloadableMetadata,
        install_dir: &Path,
        version: &GameVersion,
    ) -> bool {
        let _guard = RUN_LOCK.lock().await;
        let behavior = borrow_db_checked().settings.post_install_behavior.clone();
        let pending = {
            let database = borrow_db_checked();
            pending_scripts(&database, &meta.id, version, meta.target_platform)
        };

        match behavior {
            PostInstallBehavior::Auto => {
                self.run_reviews(meta, install_dir, version, pending).await;
            }
            PostInstallBehavior::Ask => {
                if !pending.is_empty() {
                    let _ = self.app_handle.emit(
                        "post_install_required",
                        serde_json::json!({
                            "gameId": meta.id,
                            "scripts": pending,
                        }),
                    );
                }
            }
            PostInstallBehavior::Never => {}
        }

        Self::required_satisfied(&meta.id, version, meta.target_platform)
    }

    pub async fn run_selected(
        &self,
        game_id: &str,
        script_ids: Vec<String>,
    ) -> Result<PostInstallRunReport, PostInstallError> {
        let _guard = RUN_LOCK.lock().await;
        let (meta, version, install_dir) = game_context(game_id)?;
        let pending = {
            let database = borrow_db_checked();
            pending_scripts(&database, game_id, &version, meta.target_platform)
        };
        let mut selected = script_ids
            .iter()
            .filter_map(|script_id| {
                pending
                    .iter()
                    .find(|script| script.script_id == *script_id)
                    .cloned()
            })
            .collect::<Vec<_>>();
        selected.sort_by_key(|script| script.position);
        if selected.len() != script_ids.len() || selected.is_empty() {
            return Err(PostInstallError::new(
                "one or more selected post-install scripts are not pending",
            ));
        }

        let report = self
            .run_reviews(&meta, &install_dir, &version, selected)
            .await;
        self.refresh_status(&meta, &version, &install_dir)?;
        Ok(report)
    }

    async fn run_reviews(
        &self,
        meta: &DownloadableMetadata,
        install_dir: &Path,
        version: &GameVersion,
        reviews: Vec<PendingPostInstallScript>,
    ) -> PostInstallRunReport {
        let proton_path = borrow_db_checked().applications.default_proton_path.clone();
        let mut results = Vec::new();

        for review in reviews {
            let Some(script) = version
                .post_install_scripts
                .iter()
                .find(|script| script.script_id == review.script_id)
            else {
                continue;
            };
            info!(
                "running post-install script {} for game {}",
                script.script_id, meta.id
            );
            let result = execute_script(
                script,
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
                    "post-install script {} failed for game {}: {}",
                    script.script_id, meta.id, reason
                );
            }
            record_result(
                &meta.id,
                &version.version_id,
                script,
                review.fingerprint,
                error.clone(),
            );
            results.push(PostInstallScriptResult {
                script_id: script.script_id.clone(),
                success,
                error,
            });
            if !success && script.required {
                break;
            }
        }

        PostInstallRunReport { results }
    }

    fn refresh_status(
        &self,
        meta: &DownloadableMetadata,
        version: &GameVersion,
        install_dir: &Path,
    ) -> Result<(), PostInstallError> {
        let setup_pending = version
            .setups
            .iter()
            .any(|setup| setup.platform == meta.target_platform);
        let redistributables_satisfied = RedistributableManager::all_required_installed(
            &meta.id,
            &version.redistributables,
            meta.target_platform,
        );
        let post_install_satisfied =
            Self::required_satisfied(&meta.id, version, meta.target_platform);
        let install_type = if !setup_pending && redistributables_satisfied && post_install_satisfied
        {
            InstalledGameType::Installed
        } else {
            InstalledGameType::SetupRequired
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

fn game_context(
    game_id: &str,
) -> Result<(DownloadableMetadata, GameVersion, PathBuf), PostInstallError> {
    let database = borrow_db_checked();
    let meta = database
        .applications
        .installed_game_version
        .get(game_id)
        .cloned()
        .ok_or_else(|| PostInstallError::new("game is not installed"))?;
    let install_dir = match database.applications.game_statuses.get(game_id) {
        Some(GameDownloadStatus::Installed { install_dir, .. }) => PathBuf::from(install_dir),
        _ => return Err(PostInstallError::new("game installation is unavailable")),
    };
    let version = database
        .applications
        .game_versions
        .get(&meta.version)
        .cloned()
        .ok_or_else(|| PostInstallError::new("game version is unavailable"))?;
    Ok((meta, version, install_dir))
}

fn pending_scripts(
    database: &Database,
    game_id: &str,
    version: &GameVersion,
    target_platform: Platform,
) -> Vec<PendingPostInstallScript> {
    let states = database
        .applications
        .post_install_scripts
        .get(game_id)
        .cloned()
        .unwrap_or_default();
    let mut scripts = version
        .post_install_scripts
        .iter()
        .filter(|script| {
            script.platform == target_platform && script.host_platform == Platform::HOST
        })
        .collect::<Vec<_>>();
    scripts.sort_by_key(|script| script.position);

    scripts
        .into_iter()
        .filter_map(|script| {
            let fingerprint = script_fingerprint(&version.version_id, script);
            let state = states
                .iter()
                .find(|state| {
                    state.script_id == script.script_id
                        && state.version_id == version.version_id
                        && state.fingerprint == fingerprint
                })
                .cloned();
            if state
                .as_ref()
                .is_some_and(|state| matches!(state.status, PostInstallScriptStatus::Completed))
            {
                return None;
            }
            let last_error = state.and_then(|state| match state.status {
                PostInstallScriptStatus::Failed { reason } => Some(reason),
                PostInstallScriptStatus::Completed => None,
            });
            Some(PendingPostInstallScript {
                script_id: script.script_id.clone(),
                command: script.command.clone(),
                platform: script.platform,
                host_platform: script.host_platform,
                install_mode: script.install_mode.clone(),
                position: script.position,
                required: script.required,
                fingerprint,
                last_error,
            })
        })
        .collect()
}

fn script_fingerprint(version_id: &str, script: &PostInstallScript) -> String {
    let payload = serde_json::json!({
        "versionId": version_id,
        "scriptId": script.script_id,
        "command": script.command,
        "platform": platform_name(script.platform),
        "hostPlatform": platform_name(script.host_platform),
        "installMode": script.install_mode,
        "position": script.position,
        "required": script.required,
    });
    hex::encode(Sha256::digest(
        serde_json::to_vec(&payload).expect("post-install fingerprint serialization"),
    ))
}

fn record_result(
    game_id: &str,
    version_id: &str,
    script: &PostInstallScript,
    fingerprint: String,
    error: Option<String>,
) {
    let state = PostInstallScriptState {
        script_id: script.script_id.clone(),
        version_id: version_id.to_owned(),
        fingerprint,
        status: match error {
            Some(reason) => PostInstallScriptStatus::Failed { reason },
            None => PostInstallScriptStatus::Completed,
        },
    };
    let mut database = borrow_db_mut_checked();
    let states = database
        .applications
        .post_install_scripts
        .entry(game_id.to_owned())
        .or_default();
    if let Some(existing) = states
        .iter_mut()
        .find(|existing| existing.script_id == script.script_id)
    {
        *existing = state;
    } else {
        states.push(state);
    }
}

fn execute_script(
    script: &PostInstallScript,
    game_id: &str,
    version_id: &str,
    target_platform: Platform,
    install_dir: &Path,
    proton_path: Option<&str>,
    log_root: &Path,
) -> Result<(), String> {
    let fingerprint = script_fingerprint(version_id, script);
    execute_command(
        &CommandSpec {
            command: &script.command,
            platform: script.platform,
            host_platform: script.host_platform,
            install_mode: &script.install_mode,
        },
        &CommandContext {
            operation: CommandOperation::PostInstall,
            command_id: &script.script_id,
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
        DatabaseApplications, GameVersion, PostInstallScriptState, PostInstallScriptStatus,
        models::data::UserConfiguration,
    };

    use super::*;

    fn script(id: &str, command: &str, position: usize) -> PostInstallScript {
        PostInstallScript {
            script_id: id.into(),
            command: command.into(),
            platform: Platform::Linux,
            host_platform: Platform::Linux,
            install_mode: "Native".into(),
            position,
            required: true,
        }
    }

    fn version(scripts: Vec<PostInstallScript>) -> GameVersion {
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
            post_install_scripts: scripts,
            uninstall_configurations: Vec::new(),
        }
    }

    #[test]
    fn fingerprint_changes_with_script_contents() {
        let original = script("script", "exit 0", 0);
        let changed = script("script", "exit 1", 0);

        assert_eq!(
            script_fingerprint("version", &original),
            script_fingerprint("version", &original)
        );
        assert_ne!(
            script_fingerprint("version", &original),
            script_fingerprint("version", &changed)
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn pending_scripts_filter_platform_and_completed_fingerprints() {
        let completed = script("completed", "exit 0", 0);
        let pending = script("pending", "exit 0", 1);
        let mut wrong_host = script("wrong-host", "exit 0", 2);
        wrong_host.host_platform = Platform::Windows;
        let mut wrong_target = script("wrong-target", "exit 0", 3);
        wrong_target.platform = Platform::Windows;
        let version = version(vec![
            completed.clone(),
            pending.clone(),
            wrong_host,
            wrong_target.clone(),
        ]);
        let fingerprint = script_fingerprint(&version.version_id, &completed);
        let mut database = Database {
            applications: DatabaseApplications {
                post_install_scripts: HashMap::from([(
                    "game".into(),
                    vec![PostInstallScriptState {
                        script_id: completed.script_id.clone(),
                        version_id: version.version_id.clone(),
                        fingerprint,
                        status: PostInstallScriptStatus::Completed,
                    }],
                )]),
                ..Default::default()
            },
            ..Default::default()
        };

        let reviews = pending_scripts(&database, "game", &version, Platform::Linux);
        assert_eq!(reviews.len(), 1);
        assert_eq!(reviews[0].script_id, pending.script_id);

        database.applications.post_install_scripts.clear();
        let windows_reviews = pending_scripts(&database, "game", &version, Platform::Windows);
        assert_eq!(windows_reviews.len(), 1);
        assert_eq!(windows_reviews[0].script_id, wrong_target.script_id);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn native_execution_uses_install_directory_and_context() {
        let root =
            std::env::temp_dir().join(format!("headwater-post-install-{}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game");
        let log_root = root.join("logs");
        std::fs::create_dir_all(&install_dir).unwrap();
        std::fs::write(install_dir.join("marker.txt"), "ready").unwrap();
        let script = script(
            "script",
            "test -f marker.txt && test \"$HEADWATER_GAME_ID\" = game && test \"$HEADWATER_VERSION_ID\" = version",
            0,
        );

        execute_script(
            &script,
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
        let root =
            std::env::temp_dir().join(format!("headwater-post-install-{}", uuid::Uuid::new_v4()));
        let install_dir = root.join("game");
        std::fs::create_dir_all(&install_dir).unwrap();
        let script = script("script", "exit 7", 0);

        let error = execute_script(
            &script,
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
}
