use database::{GameRedistributableState, RedistributableStatus, borrow_db_mut_checked};
use games::redistributables::RedistributableManager;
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
    let (install_dir, target_platform, redistributables) = {
        let db = database::borrow_db_checked();
        let meta = db
            .applications
            .installed_game_version
            .get(&game_id)
            .ok_or("Game not installed")?;
        let version = db
            .applications
            .game_versions
            .get(&meta.version)
            .ok_or("Game version not found")?;
        let install_dir = match db.applications.game_statuses.get(&game_id) {
            Some(database::GameDownloadStatus::Installed { install_dir, .. }) => {
                install_dir.clone()
            }
            _ => return Err("Game not in installed state".to_string()),
        };
        (
            install_dir,
            meta.target_platform,
            version.redistributables.clone(),
        )
    };

    let manager = RedistributableManager::new(app_handle);
    let install_path = std::path::Path::new(&install_dir);

    let result = manager
        .process_for_game(&game_id, install_path, target_platform, &redistributables)
        .await;

    match result {
        Ok(_) => Ok(()),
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
