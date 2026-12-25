use games::post_install::{PendingPostInstallScript, PostInstallManager, PostInstallRunReport};
use tauri::AppHandle;

#[tauri::command]
pub fn fetch_pending_post_install_scripts(
    game_id: String,
) -> Result<Vec<PendingPostInstallScript>, String> {
    PostInstallManager::pending_for_game(&game_id).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn run_post_install_scripts(
    game_id: String,
    script_ids: Vec<String>,
    app_handle: AppHandle,
) -> Result<PostInstallRunReport, String> {
    PostInstallManager::new(app_handle)
        .run_selected(&game_id, script_ids)
        .await
        .map_err(|error| error.to_string())
}
