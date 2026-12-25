use database::{GameRedistributableState, RedistributableStatus, borrow_db_mut_checked};
use games::{post_install::PostInstallManager, redistributables::RedistributableManager};
use log::{error, info};
use tauri::AppHandle;

/// Fetch the redistributable status for a game
#[tauri::command]
pub fn fetch_game_redistributables(game_id: String) -> Vec<GameRedistributableState> {
    RedistributableManager::get_game_status(&game_id)
}

/// Manually trigger installation of a redistributable for a game
#[tauri::command]
pub async fn install_game_redistributable(
    game_id: String,
    redistributable_id: String,
    app_handle: AppHandle,
) -> Result<(), String> {
    info!(
        "manual install triggered for redistributable {} on game {}",
        redistributable_id, game_id
    );

    // Get the game version to find redistributable info
    let (meta, version, install_dir) = {
        let db = database::borrow_db_checked();
        let meta = db
            .applications
            .installed_game_version
            .get(&game_id)
            .cloned()
            .ok_or("Game not installed")?;
        let version = db
            .applications
            .game_versions
            .get(&meta.version)
            .cloned()
            .ok_or("Game version not found")?;
        let install_dir = match db.applications.game_statuses.get(&game_id) {
            Some(database::GameDownloadStatus::Installed { install_dir, .. }) => {
                install_dir.clone()
            }
            _ => return Err("Game not in installed state".to_string()),
        };
        (meta, version, install_dir)
    };

    let manager = RedistributableManager::new(app_handle.clone());
    let install_path = std::path::Path::new(&install_dir);

    let result = manager
        .process_for_game(
            &game_id,
            install_path,
            meta.target_platform,
            &version.redistributables,
        )
        .await;

    match result {
        Ok(redistributables_satisfied) => {
            if redistributables_satisfied {
                PostInstallManager::new(app_handle.clone())
                    .process_for_game(&meta, install_path, &version)
                    .await;
            }
            PostInstallManager::refresh_game_status(&game_id, &app_handle)
                .map_err(|error| error.to_string())
        }
        Err(e) => {
            error!("failed to install redistributable: {}", e);
            Err(e.to_string())
        }
    }
}

/// Mark a redistributable as skipped for a game
#[tauri::command]
pub fn skip_game_redistributable(
    game_id: String,
    redistributable_id: String,
) -> Result<(), String> {
    let mut db = borrow_db_mut_checked();
    let states = db
        .applications
        .redistributables
        .entry(game_id.clone())
        .or_default();

    if let Some(state) = states
        .iter_mut()
        .find(|s| s.redistributable_id == redistributable_id)
    {
        state.status = RedistributableStatus::Skipped;
    } else {
        let mut state = GameRedistributableState::new(redistributable_id);
        state.status = RedistributableStatus::Skipped;
        states.push(state);
    }

    Ok(())
}
