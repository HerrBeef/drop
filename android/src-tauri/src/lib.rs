#![deny(unused_must_use)]
#![deny(clippy::all)]

use log::{LevelFilter, info};
use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

mod android;
mod app_category;
mod cloud_save_auto_sync;
mod cloud_save_manager;
mod cloud_save_sync;
mod commands;
mod deep_link_manager;
mod device_compat;
mod download_manager;
mod downloaded_apk_store;
mod game_library;
mod lifecycle_handler;
mod notification_manager;
mod playtime_tracker;
mod qs_tile_manager;
mod server_profile_manager;
mod settings;
mod share_target_manager;
mod tv_mode_manager;
mod update_manager;
mod widget_manager;

use cloud_save_manager::CloudSaveManager;
use deep_link_manager::DeepLinkManager;
use download_manager::DownloadManager;
use downloaded_apk_store::DownloadedApkStore;
use game_library::GameLibrary;
use lifecycle_handler::LifecycleHandler;
use notification_manager::NotificationManager;
use playtime_tracker::PlaytimeTracker;
use qs_tile_manager::QsTileManager;
use server_profile_manager::ServerProfileManager;
use settings::{ManagedSettings, SettingsStore};
use share_target_manager::ShareTargetManager;
use tv_mode_manager::TvModeManager;
use update_manager::UpdateManager;
use widget_manager::WidgetManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_logging();

    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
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
            app.manage(commands::system::ManagedCloudSaveManager(
                CloudSaveManager::new(5, 10),
            ));
            let auto_sync = std::sync::Arc::new(cloud_save_auto_sync::CloudSaveAutoSync::new());
            app.manage(commands::system::ManagedCloudSaveAutoSync(
                auto_sync.clone(),
            ));
            app.manage(commands::system::ManagedLifecycleHandler(
                LifecycleHandler::new(),
            ));
            app.manage(commands::system::ManagedNotificationManager(
                NotificationManager::new(),
            ));
            app.manage(commands::updates::ManagedUpdateManager(UpdateManager::new()));
            app.manage(commands::offline::ManagedDownloadedApkStore(
                DownloadedApkStore::new(0),
            ));
            app.manage(commands::deeplink::ManagedDeepLinkManager(
                std::sync::Mutex::new(DeepLinkManager::new()),
            ));
            app.manage(commands::sharetarget::ManagedShareTargetManager(
                std::sync::Mutex::new(ShareTargetManager::new()),
            ));
            app.manage(commands::serverprofiles::ManagedServerProfileManager(
                std::sync::Mutex::new(ServerProfileManager::new()),
            ));
            app.manage(commands::qstile::ManagedQsTileManager(
                std::sync::Mutex::new(QsTileManager::new()),
            ));
            app.manage(commands::widgets::ManagedWidgetManager(
                std::sync::Mutex::new(WidgetManager::new()),
            ));
            app.manage(commands::tvm::ManagedTvModeManager(std::sync::Mutex::new(
                TvModeManager::new(android::tv_detector::detect_tv_capabilities()),
            )));

            // Start the auto-sync background task
            {
                let auto_sync_config = auto_sync.config_ref();
                let auto_sync_notify = auto_sync.notify();
                let auto_sync_running = auto_sync.running_ref();
                let auto_sync_last = auto_sync.last_sync_ref();
                let app_handle = app.handle().clone();

                tauri::async_runtime::spawn(async move {
                    {
                        if let Ok(mut r) = auto_sync_running.lock() {
                            *r = true;
                        }
                    }
                    loop {
                        let (enabled, interval_minutes) = {
                            match auto_sync_config.lock() {
                                Ok(c) => (c.enabled, c.interval_minutes),
                                Err(_) => break,
                            }
                        };

                        if !enabled {
                            auto_sync_notify.notified().await;
                            continue;
                        }

                        let sleep = tokio::time::sleep(std::time::Duration::from_secs(
                            interval_minutes * 60,
                        ));
                        tokio::pin!(sleep);
                        tokio::select! {
                            _ = &mut sleep => {}
                            _ = auto_sync_notify.notified() => continue,
                        }

                        let still_enabled =
                            auto_sync_config.lock().map(|c| c.enabled).unwrap_or(false);
                        if !still_enabled {
                            continue;
                        }

                        // Access state via app handle
                        let uploaded = match (
                            app_handle.try_state::<commands::system::ManagedCloudSaveManager>(),
                            app_handle.try_state::<settings::ManagedSettings>(),
                        ) {
                            (Some(saves), Some(settings)) => {
                                let store = match settings.0.lock() {
                                    Ok(s) => s.clone(),
                                    Err(_) => continue,
                                };
                                cloud_save_auto_sync::CloudSaveAutoSync::sync_all_pending(
                                    &store, &saves.0,
                                )
                                .await
                            }
                            _ => continue,
                        };

                        if uploaded > 0 {
                            info!("Auto-sync: uploaded {uploaded} save(s)");
                        }
                        if let Ok(mut last) = auto_sync_last.lock() {
                            *last = Some(
                                std::time::SystemTime::now()
                                    .duration_since(std::time::UNIX_EPOCH)
                                    .map(|d| d.as_millis() as i64)
                                    .unwrap_or(0),
                            );
                        }
                    }
                    {
                        if let Ok(mut r) = auto_sync_running.lock() {
                            *r = false;
                        }
                    }
                });
            }

            // Listen for deep link events from the tauri-plugin-deep-link plugin
            // and forward them to our DeepLinkManager queue.
            let handle = app.handle().clone();
            let handle_clone = handle.clone();
            handle.deep_link().on_open_url(move |event| {
                let urls = event.urls();
                for url in urls {
                    let url_str = url.to_string();
                    info!("Deep link received: {url_str}");
                    if let Some(m) =
                        handle_clone.try_state::<commands::deeplink::ManagedDeepLinkManager>()
                        && let Ok(mut manager) = m.0.lock()
                    {
                        manager.push(&url_str);
                    }
                }
            });

            // Check for initial deep link (app was launched via deep link)
            if let Ok(Some(urls)) = handle.deep_link().get_current() {
                for url in urls {
                    let url_str = url.to_string();
                    info!("Initial deep link: {url_str}");
                    if let Some(m) =
                        handle.try_state::<commands::deeplink::ManagedDeepLinkManager>()
                        && let Ok(mut manager) = m.0.lock()
                    {
                        manager.push(&url_str);
                    }
                }
            }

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
            commands::library::library_list_games,
            commands::library::library_list_apps,
            commands::library::library_list_by_category,
            commands::library::library_set_content_type,
            commands::library::library_set_category,
            commands::library::library_set_permissions,
            commands::library::get_app_categories,
            commands::library::get_category_display_name,
            commands::library::get_permission_groups,
            commands::system::saves_create_slot,
            commands::system::saves_get_slot,
            commands::system::saves_list_slots,
            commands::system::saves_list_all,
            commands::system::saves_delete_slot,
            commands::system::saves_update_local_file,
            commands::system::saves_mark_synced,
            commands::system::saves_mark_conflict,
            commands::system::saves_resolve_conflict,
            commands::system::saves_pending_uploads,
            commands::system::saves_conflicts,
            commands::system::saves_total_size,
            commands::system::saves_slot_count,
            commands::system::saves_sync_list_remote,
            commands::system::saves_sync_create_remote,
            commands::system::saves_sync_push,
            commands::system::saves_sync_pull,
            commands::system::saves_sync_delete_remote,
            commands::system::saves_auto_sync_status,
            commands::system::saves_auto_sync_get_config,
            commands::system::saves_auto_sync_set_config,
            commands::system::saves_auto_sync_set_enabled,
            commands::system::saves_auto_sync_set_interval,
            commands::system::saves_auto_sync_trigger,
            commands::system::saves_list_scripts,
            commands::system::saves_get_script,
            commands::system::saves_get_script_ratings,
            commands::system::saves_submit_rating,
            commands::system::lifecycle_get_state,
            commands::system::lifecycle_is_foreground,
            commands::system::lifecycle_transition,
            commands::system::notifications_list,
            commands::system::notifications_list_unread,
            commands::system::notifications_unread_count,
            commands::system::notifications_mark_read,
            commands::system::notifications_mark_all_read,
            commands::system::notifications_dismiss,
            commands::system::notifications_clear_all,
            commands::system::notifications_notify_download_completed,
            commands::system::notifications_notify_update_available,
            commands::updates::updates_record_check,
            commands::updates::updates_list_available,
            commands::updates::updates_available_count,
            commands::updates::updates_has_update,
            commands::updates::updates_get_available,
            commands::updates::updates_total_download_size,
            commands::updates::updates_last_check_at,
            commands::updates::updates_create_task,
            commands::updates::updates_create_all_tasks,
            commands::updates::updates_list_tasks,
            commands::updates::updates_get_task,
            commands::updates::updates_set_task_status,
            commands::updates::updates_set_task_progress,
            commands::updates::updates_set_task_failed,
            commands::updates::updates_remove_task,
            commands::updates::updates_clear_available,
            commands::updates::updates_clear_all,
            commands::compat::get_device_compatibility_info_command,
            commands::compat::check_device_compatibility,
            commands::offline::downloaded_apks_add,
            commands::offline::downloaded_apks_list,
            commands::offline::downloaded_apks_get,
            commands::offline::downloaded_apks_get_by_package,
            commands::offline::downloaded_apks_remove,
            commands::offline::downloaded_apks_remove_by_package,
            commands::offline::downloaded_apks_count,
            commands::offline::downloaded_apks_total_size,
            commands::offline::downloaded_apks_summary,
            commands::offline::downloaded_apks_clear_all,
            commands::offline::downloaded_apks_cleanup_old,
            commands::offline::downloaded_apks_set_checksum,
            commands::offline::downloaded_apks_parse_file_type,
            commands::deeplink::deep_link_parse,
            commands::deeplink::deep_link_register,
            commands::deeplink::deep_link_peek,
            commands::deeplink::deep_link_pop,
            commands::deeplink::deep_link_list,
            commands::deeplink::deep_link_count,
            commands::deeplink::deep_link_has_pending,
            commands::deeplink::deep_link_clear,
            commands::deeplink::deep_link_route,
            commands::deeplink::deep_link_get_intent_url,
            commands::deeplink::deep_link_was_launched_from_link,
            commands::deeplink::deep_link_register_intent,
            commands::sharetarget::share_target_list_pending,
            commands::sharetarget::share_target_list,
            commands::sharetarget::share_target_get,
            commands::sharetarget::share_target_pending_count,
            commands::sharetarget::share_target_count,
            commands::sharetarget::share_target_add,
            commands::sharetarget::share_target_confirm,
            commands::sharetarget::share_target_dismiss,
            commands::sharetarget::share_target_remove,
            commands::sharetarget::share_target_set_metadata,
            commands::sharetarget::share_target_set_error,
            commands::sharetarget::share_target_clear_terminal,
            commands::sharetarget::share_target_clear_all,
            commands::sharetarget::share_target_was_launched_from_share,
            commands::sharetarget::share_target_get_intent_info,
            commands::sharetarget::share_target_register_intent,
            commands::sharetarget::share_target_detect_file_type,
            commands::sharetarget::share_target_is_supported_mime,
            commands::serverprofiles::server_profiles_list,
            commands::serverprofiles::server_profiles_get,
            commands::serverprofiles::server_profiles_get_active,
            commands::serverprofiles::server_profiles_get_active_alias,
            commands::serverprofiles::server_profiles_add,
            commands::serverprofiles::server_profiles_update,
            commands::serverprofiles::server_profiles_set_auth,
            commands::serverprofiles::server_profiles_clear_auth,
            commands::serverprofiles::server_profiles_remove,
            commands::serverprofiles::server_profiles_set_active,
            commands::serverprofiles::server_profiles_count,
            commands::serverprofiles::server_profiles_exists,
            commands::serverprofiles::server_profiles_export,
            commands::serverprofiles::server_profiles_import,
            commands::serverprofiles::server_profiles_clear_all,
            commands::qstile::qs_tile_get_state,
            commands::qstile::qs_tile_toggle_pause,
            commands::qstile::qs_tile_set_paused,
            commands::qstile::qs_tile_is_paused,
            commands::qstile::qs_tile_update_summary,
            commands::qstile::qs_tile_get_summary,
            commands::qstile::qs_tile_get_label,
            commands::qstile::qs_tile_get_subtitle,
            commands::widgets::widgets_list,
            commands::widgets::widgets_get_continue_playing,
            commands::widgets::widgets_update_continue_playing,
            commands::widgets::widgets_set_continue_playing_game,
            commands::widgets::widgets_clear_continue_playing,
            commands::widgets::widgets_get_download_status,
            commands::widgets::widgets_update_download_status,
            commands::widgets::widgets_clear_download_status,
            commands::tvm::tv_mode_get_state,
            commands::tvm::tv_mode_is_tv,
            commands::tvm::tv_mode_is_enabled,
            commands::tvm::tv_mode_set_enabled,
            commands::tvm::tv_mode_get_capabilities,
            commands::tvm::tv_mode_detect_capabilities,
            commands::tvm::tv_mode_handle_dpad_key,
            commands::tvm::tv_mode_handle_key_code,
            commands::tvm::tv_mode_get_focus_state,
            commands::tvm::tv_mode_set_total_items,
            commands::tvm::tv_mode_set_focus,
            commands::tvm::tv_mode_clear_focus,
            commands::tvm::tv_mode_get_ui_scale,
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
