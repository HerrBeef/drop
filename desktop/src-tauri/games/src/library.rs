use bitcode::{Decode, Encode};
use database::{
    ApplicationTransientStatus, Database, DownloadableMetadata, GameDownloadStatus, GameVersion,
    PendingPlaytimeSession, borrow_db_checked, borrow_db_mut_checked,
    models::data::{InstalledGameType, UserConfiguration},
};
use log::{debug, error, warn};
use remote::{
    auth::generate_authorization_header,
    cache::{cache_object_db, get_cached_object_db},
    error::{DropServerError, RemoteAccessError},
    requests::{generate_url, make_authenticated_post},
    utils::{DROP_CLIENT_ASYNC, app_is_offline},
};
use serde::{Deserialize, Serialize};
use std::fs::remove_dir_all;
use std::thread::spawn;
use tauri::AppHandle;
use tokio::sync::Mutex;
use utils::app_emit;
use uuid::Uuid;

use crate::{
    post_install::PostInstallManager,
    state::{GameStatusManager, GameStatusWithTransient},
};

#[derive(Serialize, Deserialize, Debug)]
pub struct FetchGameStruct {
    pub game: Game,
    pub status: GameStatusWithTransient,
    pub version: Option<GameVersion>,
}

impl FetchGameStruct {
    pub fn new(game: Game, status: GameStatusWithTransient, version: Option<GameVersion>) -> Self {
        Self {
            game,
            status,
            version,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, Encode, Decode)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: String,
    #[serde(rename = "type")]
    pub game_type: String,
    pub m_name: String,
    pub m_short_description: String,
    pub m_description: String,
    // mDevelopers
    // mPublishers
    pub m_icon_object_id: String,
    pub m_banner_object_id: String,
    pub m_cover_object_id: String,
    pub m_image_library_object_ids: Vec<String>,
    pub m_image_carousel_object_ids: Vec<String>,
    pub library_path: String,
    #[serde(default)]
    pub playtime: Vec<GamePlaytime>,
}
#[derive(Serialize, Deserialize, Clone, Debug, Default, Encode, Decode)]
#[serde(rename_all = "camelCase")]
pub struct GamePlaytime {
    pub seconds: i32,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PlaytimeUpdate {
    id: String,
    client_id: String,
    seconds: u64,
}

const MAX_PLAYTIME_SESSION_SECONDS: u64 = 31_536_000;
static PLAYTIME_SYNC_LOCK: Mutex<()> = Mutex::const_new(());
impl Game {
    pub fn id(&self) -> &String {
        &self.id
    }
}
#[derive(serde::Serialize, Clone)]
pub struct GameUpdateEvent {
    pub game_id: String,
    pub status: (
        Option<GameDownloadStatus>,
        Option<ApplicationTransientStatus>,
    ),
    pub version: Option<GameVersion>,
}

/**
 * Called by:
 *  - on_cancel, when cancelled, for obvious reasons
 *  - when downloading, so if drop unexpectedly quits, we can resume the download. hidden by the "Downloading..." transient state, though
 *  - when scanning, to import the game
 */
pub fn set_partially_installed(
    meta: &DownloadableMetadata,
    install_dir: String,
    app_handle: Option<&AppHandle>,
    configuration: UserConfiguration,
) {
    set_partially_installed_db(
        &mut borrow_db_mut_checked(),
        meta,
        install_dir,
        app_handle,
        configuration,
    );
}

pub fn set_partially_installed_db(
    db_lock: &mut Database,
    meta: &DownloadableMetadata,
    install_dir: String,
    app_handle: Option<&AppHandle>,
    configuration: UserConfiguration,
) {
    db_lock.applications.transient_statuses.remove(meta);
    db_lock.applications.game_statuses.insert(
        meta.id.clone(),
        GameDownloadStatus::Installed {
            install_type: InstalledGameType::PartiallyInstalled { configuration },
            version_id: meta.version.clone(),
            install_dir,
            update_available: false,
        },
    );
    db_lock
        .applications
        .installed_game_version
        .insert(meta.id.clone(), meta.clone());

    if let Some(app_handle) = app_handle {
        push_game_update(
            app_handle,
            &meta.id,
            None,
            GameStatusManager::fetch_state(&meta.id, db_lock),
        );
    }
}

pub fn uninstall_game_logic(meta: DownloadableMetadata, app_handle: &AppHandle) {
    debug!("triggered uninstall for agent");
    let mut db_handle = borrow_db_mut_checked();
    db_handle
        .applications
        .transient_statuses
        .insert(meta.clone(), ApplicationTransientStatus::Uninstalling {});

    push_game_update(
        app_handle,
        &meta.id,
        None,
        GameStatusManager::fetch_state(&meta.id, &db_handle),
    );

    let previous_state = db_handle.applications.game_statuses.get(&meta.id).cloned();

    let previous_state = if let Some(state) = previous_state {
        state
    } else {
        warn!("uninstall job doesn't have previous state, failing silently");
        return;
    };

    if let Some((_, install_dir)) = match previous_state {
        GameDownloadStatus::Installed {
            install_type: _,
            version_id: version_name,
            install_dir,
            update_available: _,
        } => Some((version_name, install_dir)),
        _ => None,
    } {
        db_handle
            .applications
            .transient_statuses
            .insert(meta.clone(), ApplicationTransientStatus::Uninstalling {});

        drop(db_handle);

        let app_handle = app_handle.clone();
        spawn(move || {
            if let Err(e) = remove_dir_all(install_dir) {
                error!("{e}");
            }
            let mut db_handle = borrow_db_mut_checked();
            db_handle.applications.transient_statuses.remove(&meta);
            db_handle
                .applications
                .installed_game_version
                .remove(&meta.id);
            db_handle.applications.post_install_scripts.remove(&meta.id);
            db_handle
                .applications
                .game_statuses
                .insert(meta.id.clone(), GameDownloadStatus::Remote {});
            let _ = db_handle.applications.transient_statuses.remove(&meta);

            push_game_update(
                &app_handle,
                &meta.id,
                None,
                GameStatusManager::fetch_state(&meta.id, &db_handle),
            );

            debug!("uninstalled game id {}", &meta.id);
            app_emit!(&app_handle, "update_library", ());
        });
    } else {
        warn!("invalid previous state for uninstall, failing silently.");
    }
}

pub fn get_current_meta(game_id: &String) -> Option<DownloadableMetadata> {
    borrow_db_checked()
        .applications
        .installed_game_version
        .get(game_id)
        .cloned()
}

pub async fn on_game_complete(
    meta: &DownloadableMetadata,
    configuration: UserConfiguration,
    install_dir: String,
    app_handle: &AppHandle,
) -> Result<(), RemoteAccessError> {
    // Fetch game version information from remote
    let response = generate_url(
        &["/api/v1/client/game", &meta.id, "version", &meta.version],
        &[],
    )?;
    let response = DROP_CLIENT_ASYNC
        .get(response)
        .header("Authorization", generate_authorization_header())
        .send()
        .await?;

    if !response.status().is_success() {
        return Err(RemoteAccessError::InvalidResponse(response.json().await?));
    }

    let mut game_version: GameVersion = response.json().await?;
    game_version.user_configuration = configuration;

    {
        let mut handle = borrow_db_mut_checked();
        handle
            .applications
            .game_versions
            .insert(meta.version.clone(), game_version.clone());
        handle
            .applications
            .installed_game_version
            .insert(meta.id.clone(), meta.clone());
    }

    // Process redistributables for this game/platform
    let redistributables_satisfied = {
        let manager = crate::redistributables::RedistributableManager::new(app_handle.clone());
        let install_path = std::path::Path::new(&install_dir);
        manager
            .process_for_game(
                &meta.id,
                install_path,
                meta.target_platform,
                &game_version.redistributables,
            )
            .await
            .unwrap_or_else(|e| {
                warn!("redistributable processing failed: {}", e);
                false
            })
    };

    let post_install_satisfied = if redistributables_satisfied {
        PostInstallManager::new(app_handle.clone())
            .process_for_game(meta, std::path::Path::new(&install_dir), &game_version)
            .await
    } else {
        PostInstallManager::required_satisfied(&meta.id, &game_version, meta.target_platform)
    };

    let setup_configuration = game_version
        .setups
        .iter()
        .find(|v| v.platform == meta.target_platform);

    let status = GameDownloadStatus::Installed {
        version_id: meta.version.clone(),
        install_dir,
        install_type: if setup_configuration.is_none()
            && redistributables_satisfied
            && post_install_satisfied
        {
            InstalledGameType::Installed
        } else {
            InstalledGameType::SetupRequired
        },
        update_available: false,
    };

    let mut db_handle = borrow_db_mut_checked();
    db_handle
        .applications
        .game_statuses
        .insert(meta.id.clone(), status.clone());
    db_handle.applications.transient_statuses.remove(meta);
    drop(db_handle);
    app_emit!(
        app_handle,
        &format!("update_game/{}", meta.id),
        GameUpdateEvent {
            game_id: meta.id.clone(),
            status: (Some(status), None),
            version: Some(game_version),
        }
    );

    app_emit!(app_handle, "update_library", ());

    Ok(())
}

fn playtime_client_id(database: &Database) -> Result<String, RemoteAccessError> {
    database
        .auth
        .as_ref()
        .map(|auth| auth.client_id.clone())
        .ok_or_else(|| {
            RemoteAccessError::HandshakeFailed(
                "Cannot track playtime without an authenticated client".to_owned(),
            )
        })
}

fn queue_playtime_sessions(database: &mut Database, game_id: &str, client_id: &str, seconds: u64) {
    let mut remaining = seconds;
    while remaining > 0 {
        let chunk = remaining.min(MAX_PLAYTIME_SESSION_SECONDS);
        database.queue_playtime_session(PendingPlaytimeSession::new(
            Uuid::new_v4().to_string(),
            game_id.to_owned(),
            client_id.to_owned(),
            chunk,
        ));
        remaining -= chunk;
    }
}

fn migrate_legacy_playtime(database: &mut Database, client_id: &str) {
    let legacy = std::mem::take(&mut database.pending_playtime);
    for (game_id, seconds) in legacy {
        queue_playtime_sessions(database, &game_id, client_id, seconds);
    }
}

async fn post_playtime_session(session: &PendingPlaytimeSession) -> Result<i32, RemoteAccessError> {
    let endpoint = generate_url(&["/api/v1/client/playtime", &session.game_id], &[])?;
    let response = make_authenticated_post(
        endpoint,
        &PlaytimeUpdate {
            id: session.id.clone(),
            client_id: session.client_id.clone(),
            seconds: session.seconds,
        },
    )
    .await?;

    if !response.status().is_success() {
        let status = response.status().as_u16() as usize;
        let mut error = response.json().await.unwrap_or(DropServerError {
            status_code: status,
            status_message: "Server Error".to_owned(),
            message: "Invalid response from server.".to_owned(),
        });
        error.status_code = status;
        return Err(RemoteAccessError::InvalidResponse(error));
    }

    Ok(response.json::<GamePlaytime>().await?.seconds)
}

fn complete_playtime_session(session: &PendingPlaytimeSession, authoritative_seconds: i32) {
    let mut database = borrow_db_mut_checked();
    database.complete_playtime_session(&session.id);

    let cache_key = format!("game/{}", session.game_id);
    if let Ok(mut game) = get_cached_object_db::<Game>(&cache_key, &database) {
        if let Some(playtime) = game.playtime.first_mut() {
            playtime.seconds = authoritative_seconds;
        } else {
            game.playtime.push(GamePlaytime {
                seconds: authoritative_seconds,
            });
        }
        if let Err(error) = cache_object_db(&cache_key, &game, &database) {
            warn!(
                "Failed to update cached playtime for {}: {error}",
                session.game_id
            );
        }
    }

    debug!(
        "synced playtime session {} for game {}",
        session.id, session.game_id
    );
}

pub async fn sync_pending_playtime() -> Result<(), RemoteAccessError> {
    let _guard = PLAYTIME_SYNC_LOCK.lock().await;

    {
        let mut database = borrow_db_mut_checked();
        let Ok(client_id) = playtime_client_id(&database) else {
            return Ok(());
        };
        migrate_legacy_playtime(&mut database, &client_id);
    }

    if app_is_offline().await {
        return Ok(());
    }

    loop {
        let session = borrow_db_checked()
            .pending_playtime_sessions
            .first()
            .cloned();
        let Some(session) = session else {
            return Ok(());
        };

        let authoritative_seconds = post_playtime_session(&session).await?;
        complete_playtime_session(&session, authoritative_seconds);
    }
}

pub async fn report_playtime(game_id: String, seconds: u64) -> Result<(), RemoteAccessError> {
    if seconds == 0 {
        return Ok(());
    }

    {
        let mut database = borrow_db_mut_checked();
        let client_id = playtime_client_id(&database)?;
        migrate_legacy_playtime(&mut database, &client_id);
        queue_playtime_sessions(&mut database, &game_id, &client_id, seconds);
    }

    match sync_pending_playtime().await {
        Err(error) if error.is_retryable() => {
            debug!("playtime for game {game_id} remains queued after a server error: {error}");
            Ok(())
        }
        result => result,
    }
}

pub fn push_game_update(
    app_handle: &AppHandle,
    game_id: &String,
    version: Option<GameVersion>,
    status: GameStatusWithTransient,
) {
    if let Some(GameDownloadStatus::Installed {
        install_type: InstalledGameType::Installed | InstalledGameType::SetupRequired,
        ..
    }) = &status.0
        && version.is_none()
    {
        panic!("pushed game for installed game that doesn't have version information");
    }

    app_emit!(
        app_handle,
        &format!("update_game/{game_id}"),
        GameUpdateEvent {
            game_id: game_id.clone(),
            status,
            version,
        }
    );
}

#[cfg(test)]
mod tests {
    use super::{MAX_PLAYTIME_SESSION_SECONDS, migrate_legacy_playtime, queue_playtime_sessions};
    use database::Database;
    use std::collections::HashSet;

    #[test]
    fn new_playtime_is_split_into_uploadable_sessions() {
        let mut database = Database::default();

        queue_playtime_sessions(
            &mut database,
            "game-1",
            "client-1",
            MAX_PLAYTIME_SESSION_SECONDS + 1,
        );

        assert_eq!(database.pending_playtime_sessions.len(), 2);
        assert_eq!(
            database.pending_playtime_sessions[0].seconds,
            MAX_PLAYTIME_SESSION_SECONDS
        );
        assert_eq!(database.pending_playtime_sessions[1].seconds, 1);
        assert!(
            database
                .pending_playtime_sessions
                .iter()
                .all(|session| session.client_id == "client-1")
        );
    }

    #[test]
    fn legacy_playtime_migrates_without_losing_seconds() {
        let mut database = Database::default();
        database
            .pending_playtime
            .insert("game-1".to_owned(), MAX_PLAYTIME_SESSION_SECONDS + 5);

        migrate_legacy_playtime(&mut database, "client-1");

        assert!(database.pending_playtime.is_empty());
        assert_eq!(database.pending_playtime_sessions.len(), 2);
        assert_eq!(
            database
                .pending_playtime_sessions
                .iter()
                .map(|session| session.seconds)
                .sum::<u64>(),
            MAX_PLAYTIME_SESSION_SECONDS + 5
        );
        assert_eq!(
            database
                .pending_playtime_sessions
                .iter()
                .map(|session| session.id.as_str())
                .collect::<HashSet<_>>()
                .len(),
            2
        );
    }
}
