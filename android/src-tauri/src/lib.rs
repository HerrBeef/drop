#![deny(unused_must_use)]
#![deny(clippy::all)]

use log::{LevelFilter, info};
use tauri::Manager;

mod android;
mod commands;
mod download_manager;
mod game_library;
mod playtime_tracker;
mod settings;

use download_manager::DownloadManager;
use game_library::GameLibrary;
use playtime_tracker::PlaytimeTracker;
use settings::{ManagedSettings, SettingsStore};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();

    tauri::Builder::default()
        .setup(|app| {
            info!("Headwater Android client starting");
            let settings = match SettingsStore::load(app.handle()) {
                Ok(s) => s,
                Err(e) => {
                    log::warn!("Failed to load settings, using defaults: {e}");
                    SettingsStore::default()
                }
            };
            app.manage(ManagedSettings(std::sync::Mutex::new(settings)));
            app.manage(commands::downloads::ManagedDownloadManager(
                DownloadManager::new(),
            ));
            app.manage(commands::library::ManagedGameLibrary(GameLibrary::new()));
            app.manage(commands::library::ManagedPlaytimeTracker(
                PlaytimeTracker::new(),
            ));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::settings::get_settings,
            commands::settings::set_server_url,
            commands::settings::set_auth_token,
            commands::settings::clear_auth,
            commands::settings::get_server_status,
            commands::device::get_device_info_command,
            commands::device::list_installed_packages_command,
            commands::device::is_package_installed_command,
            commands::device::check_version_newer,
            commands::downloads::enqueue_download,
            commands::downloads::list_downloads,
            commands::downloads::get_download,
            commands::downloads::pause_download,
            commands::downloads::resume_download,
            commands::downloads::cancel_download,
            commands::downloads::remove_download,
            commands::downloads::clear_finished_downloads,
            commands::downloads::get_download_summary,
            commands::downloads::update_download_status,
            commands::downloads::update_download_progress,
            commands::downloads::install_apk_command,
            commands::downloads::uninstall_package_command,
            commands::downloads::check_apk_compatibility,
            commands::downloads::validate_package_name,
            commands::downloads::get_apk_file_type,
            commands::downloads::parse_apk_metadata,
            commands::downloads::is_split_apk_format,
            commands::downloads::get_download_progress_percent,
            commands::downloads::fail_download,
            commands::downloads::get_known_abis,
            commands::library::library_add_entry,
            commands::library::library_remove_entry,
            commands::library::library_get_entry,
            commands::library::library_list_entries,
            commands::library::library_list_recent,
            commands::library::library_contains,
            commands::library::library_count,
            commands::library::library_update_version,
            commands::library::library_set_launch_config,
            commands::library::launch_game,
            commands::library::launch_game_with_config,
            commands::library::stop_game,
            commands::library::playtime_start_session,
            commands::library::playtime_end_session,
            commands::library::playtime_get_active_session,
            commands::library::playtime_is_active,
            commands::library::playtime_get_summary,
            commands::library::playtime_list_active_sessions,
            commands::library::playtime_end_all_sessions,
            commands::library::playtime_cleanup_old_sessions,
            commands::library::library_get_by_game_id,
            commands::library::library_total_playtime,
            commands::library::library_check_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Headwater Android");
}

fn init_logging() {
    #[cfg(target_os = "android")]
    {
        let _ = fern::Dispatch::new()
            .level(LevelFilter::Debug)
            .chain(fern::Output::call(|record| {
                log::info!("{}", record.args());
            }))
            .apply();
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = fern::Dispatch::new()
            .level(LevelFilter::Debug)
            .chain(std::io::stdout())
            .apply();
    }
}
