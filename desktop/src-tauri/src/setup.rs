use games::setup::{PendingSetup, SetupManager, SetupRunReport};
use tauri::AppHandle;

#[tauri::command]
pub fn fetch_pending_setups(game_id: String) -> Result<Vec<PendingSetup>, String> {
    SetupManager::pending_for_game(&game_id).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn run_setup_chain(
    game_id: String,
    app_handle: AppHandle,
) -> Result<SetupRunReport, String> {
    SetupManager::new(app_handle)
        .run_pending_for_game(&game_id)
        .await
        .map_err(|error| error.to_string())
}
