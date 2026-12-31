#![deny(unused_must_use)]
#![feature(nonpoison_mutex)]
#![feature(sync_nonpoison)]
#![deny(clippy::all)]

use std::{
    env,
    fs::File,
    io::Write,
    panic::PanicHookInfo,
    path::Path,
    str::FromStr,
    sync::{
        atomic::{AtomicBool, Ordering},
        nonpoison::Mutex,
    },
    time::SystemTime,
};

use ::client::{
    app_state::{AppState, UmuState},
    app_status::AppStatus,
    autostart::sync_autostart_on_startup,
    umu::UMU_LAUNCHER,
};
use ::download_manager::DownloadManagerWrapper;
use ::games::{library::sync_pending_playtime, scan::scan_install_dirs};
use ::process::ProcessManagerWrapper;
use ::remote::{
    auth::{self, HandshakeRequestBody, HandshakeResponse, generate_authorization_header},
    cache::clear_cached_object,
    error::RemoteAccessError,
    fetch_object::fetch_object_wrapper,
    server_proto::handle_server_proto_wrapper,
    utils::{DROP_APP_HANDLE, DROP_CLIENT_ASYNC},
};
use database::{
    DB, GameDownloadStatus, borrow_db_checked, borrow_db_mut_checked, db::DATA_ROOT_DIR,
};
use log::{LevelFilter, debug, info, warn};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, WebviewBuilder,
    WebviewUrl, WindowBuilder, WindowEvent,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::DialogExt;
use url::Url;
use utils::app_emit;

mod client;
mod cloud_saves;
mod cloud_saves_ludusavi;
mod cloud_saves_script;
mod collections;
mod download_manager;
mod downloads;
mod games;
mod post_install;
mod process;
mod redistributables;
mod remote;
mod scheduler;
mod settings;
mod setup;
mod updates;

use client::*;
use download_manager::*;
use downloads::*;
use games::*;
use post_install::*;
use process::*;
use redistributables::*;
use remote::*;
use settings::*;
use setup::*;

use crate::scheduler::scheduler_task;

async fn setup(handle: AppHandle) -> AppState {
    let log_level = LevelFilter::from_str(&env::var("RUST_LOG").unwrap_or(String::from("Info")))
        .expect("Invalid log level");

    let colors = fern::colors::ColoredLevelConfig::new();
    let time_format =
        time::macros::format_description!("[year]-[month]-[day] [hour]:[minute]:[second]");

    fern::Dispatch::new()
        .format(move |out, message, record| {
            out.finish(format_args!(
                "{} | {} | {}:{} - {}",
                time::OffsetDateTime::now_local()
                    .unwrap_or_else(|_| time::OffsetDateTime::now_utc())
                    .format(time_format)
                    .expect("formatting failed"),
                record.level(),
                record.file().unwrap_or("unknown"),
                record.line().unwrap_or(0),
                message
            ))
        })
        .level(log_level)
        .chain(fern::log_file(DATA_ROOT_DIR.join("./drop.log")).expect("Failed to setup logfile"))
        .chain(
            fern::Dispatch::new()
                .format(move |out, message, record| {
                    out.finish(format_args!(
                        "{} | {} | {}:{} - {}",
                        time::OffsetDateTime::now_local()
                            .unwrap_or_else(|_| time::OffsetDateTime::now_utc())
                            .format(time_format)
                            .expect("formatting failed"),
                        colors.color(record.level()),
                        record.file().unwrap_or("unknown"),
                        record.line().unwrap_or(0),
                        message
                    ))
                })
                .chain(std::io::stdout()),
        )
        .apply()
        .expect("Failed to initialise logging");

    ProcessManagerWrapper::init(handle.clone());
    DownloadManagerWrapper::init(handle.clone());

    debug!("checking if database is set up");
    let is_set_up = DB.database_is_set_up();

    #[cfg(not(target_os = "linux"))]
    let umu_state = UmuState::NotNeeded;

    #[cfg(target_os = "linux")]
    let umu_state = match UMU_LAUNCHER.is_some() {
        true => UmuState::Installed,
        false => UmuState::NotInstalled,
    };

    scan_install_dirs();

    if !is_set_up {
        return AppState {
            status: AppStatus::NotConfigured,
            user: None,
            umu_state,
        };
    }

    debug!("database is set up");

    let (app_status, user) = auth::setup().await;

    if app_status == AppStatus::SignedIn
        && let Err(error) = sync_pending_playtime().await
    {
        warn!("failed to sync pending playtime during startup: {error}");
    }

    let db_handle = borrow_db_checked();
    let mut missing_games = Vec::new();
    let statuses = db_handle.applications.game_statuses.clone();
    drop(db_handle);

    for (game_id, status) in statuses {
        match status {
            GameDownloadStatus::Remote {} => {}
            GameDownloadStatus::Installed { install_dir, .. } => {
                let install_dir_path = Path::new(&install_dir);
                if !install_dir_path.exists() {
                    missing_games.push(game_id);
                }
            }
        }
    }

    info!("detected games missing: {missing_games:?}");

    let mut db_handle = borrow_db_mut_checked();
    for game_id in missing_games {
        db_handle
            .applications
            .game_statuses
            .entry(game_id)
            .and_modify(|v| *v = GameDownloadStatus::Remote {});
    }

    drop(db_handle);

    debug!("finished setup!");

    // Sync autostart state
    if let Err(e) = sync_autostart_on_startup(&handle) {
        warn!("failed to sync autostart state: {e}");
    }

    AppState {
        status: app_status,
        user,
        umu_state,
    }
}

pub fn custom_panic_handler(e: &PanicHookInfo) -> Option<()> {
    let crash_file = DATA_ROOT_DIR.join(format!(
        "crash-{}.log",
        SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .ok()?
            .as_secs()
    ));
    let mut file = File::create_new(crash_file).ok()?;
    file.write_all(format!("Headwater crashed with the following panic:\n{e}").as_bytes())
        .ok()?;
    drop(file);

    Some(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // let global_span = span!(Level::TRACE, "global_span");
    // let _enter = global_span.enter();
    std::panic::set_hook(Box::new(|e| {
        let _ = custom_panic_handler(e);
        println!("{e}");
    }));

    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_dialog::init());

    #[cfg(desktop)]
    #[allow(unused_variables)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|_app, argv, _cwd| {
            // when defining deep link schemes at runtime, you must also check `argv` here
        }));
    }

    let app = builder
        .plugin(tauri_plugin_deep_link::init())
        .invoke_handler(tauri::generate_handler![
            // Core utils
            fetch_state,
            quit,
            fetch_system_data,
            open_fs,
            // User utils
            update_settings,
            fetch_settings,
            // Auth
            auth_initiate,
            auth_initiate_code,
            retry_connect,
            manual_receive_handshake,
            sign_out,
            // Remote
            use_remote,
            gen_drop_url,
            fetch_drop_object,
            check_online,
            // Library
            fetch_library,
            fetch_game,
            add_download_dir,
            delete_download_dir,
            fetch_download_dir_stats,
            fetch_game_status,
            fetch_game_version_options,
            update_game_configuration,
            // Redistributables
            fetch_game_redistributables,
            install_game_redistributable,
            skip_game_redistributable,
            fetch_pending_post_install_scripts,
            run_post_install_scripts,
            // Setup installers
            fetch_pending_setups,
            run_setup_chain,
            // Downloads
            download_game,
            resume_download,
            move_download_in_queue,
            pause_downloads,
            resume_downloads,
            cancel_game,
            fetch_uninstall_configuration,
            uninstall_game,
            // Processes
            launch_game,
            kill_game,
            toggle_autostart,
            get_autostart_enabled,
            open_process_logs,
            get_launch_options,
            get_process_handlers,
            #[cfg(target_os = "linux")]
            ::process::compat::fetch_proton_paths,
            #[cfg(target_os = "linux")]
            ::process::compat::add_proton_layer,
            #[cfg(target_os = "linux")]
            ::process::compat::remove_proton_layer,
            #[cfg(target_os = "linux")]
            ::process::compat::set_default,
            // Cloud Saves
            cloud_saves::cloud_saves_list,
            cloud_saves::cloud_saves_create,
            cloud_saves::cloud_saves_delete,
            cloud_saves::cloud_saves_backup,
            cloud_saves::cloud_saves_restore,
            cloud_saves::cloud_saves_detect,
            cloud_saves::cloud_saves_backup_script,
            cloud_saves::cloud_saves_detect_ludusavi,
            cloud_saves::cloud_saves_backup_ludusavi,
            cloud_saves::cloud_saves_list_scripts,
            cloud_saves::cloud_saves_get_script,
            cloud_saves::cloud_saves_detect_conflicts,
            cloud_saves::cloud_saves_resolve_conflict,
            cloud_saves::cloud_saves_get_script_ratings,
            cloud_saves::cloud_saves_submit_rating,
        ])
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--minimize"]),
        ))
        .setup(|app| {
            let handle = app.handle().clone();

            tauri::async_runtime::block_on(async move {
                let state = setup(handle.clone()).await;
                info!("initialized drop client");
                app.manage(Mutex::new(state));

                let global_app_handle = handle;
                {
                    let mut app_handle_lock = DROP_APP_HANDLE.lock().await;
                    app_handle_lock.replace(global_app_handle);
                };

                {
                    use tauri_plugin_deep_link::DeepLinkExt;
                    let _ = app.deep_link().register_all();
                    debug!("registered all pre-defined deep links");
                }

                let handle = app.handle().clone();

                let width = 1536.0;
                let height = 864.0;

                let main_window = WindowBuilder::new(&handle, "main")
                    .title("Headwater Desktop App")
                    .min_inner_size(1000.0, 500.0)
                    .inner_size(width, height)
                    .decorations(false)
                    .shadow(false)
                    .build()
                    .expect("failed to build main window");

                main_window
                    .add_child(
                        WebviewBuilder::new("frontend", WebviewUrl::App("main".into()))
                            .auto_resize(),
                        LogicalPosition::new(0., 0.),
                        LogicalSize::new(width, height),
                    )
                    .expect("failed to create frontend webview");

                app.deep_link().on_open_url(move |event| {
                    debug!("handling drop:// url");
                    let binding = event.urls();
                    let url = match binding.first() {
                        Some(url) => url,
                        None => {
                            warn!("No value received from deep link. Is this a drop server?");
                            return;
                        }
                    };
                    if let Some("handshake") = url.host_str() {
                        tauri::async_runtime::spawn(receive_handshake(
                            handle.clone(),
                            url.path().to_string(),
                        ));
                    }
                });
                let open_menu_item = MenuItem::with_id(app, "open", "Open", true, None::<&str>)
                    .expect("Failed to generate open menu item");

                let sep = PredefinedMenuItem::separator(app)
                    .expect("Failed to generate menu separator item");

                let quit_menu_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)
                    .expect("Failed to generate quit menu item");

                let menu = Menu::with_items(
                    app,
                    &[
                        &open_menu_item,
                        &sep,
                        /*
                        &MenuItem::with_id(app, "show_library", "Library", true, None::<&str>)?,
                        &MenuItem::with_id(app, "show_settings", "Settings", true, None::<&str>)?,
                        &PredefinedMenuItem::separator(app)?,
                         */
                        &quit_menu_item,
                    ],
                )
                .expect("Failed to generate menu");

                if env::var("NO_TRAY_ICON").is_ok_and(|value| value.to_lowercase() == "true") {
                    TRAY_DISABLED.store(true, Ordering::Relaxed);
                } else if !tray_icon_supported() {
                    // Don't disable here — the TrayIconBuilder may still succeed
                    // (e.g. the tray-icon crate may find the library via different
                    // search paths, or use a D-Bus StatusNotifierItem fallback).
                    // The build() result below is the authoritative gatekeeper.
                    debug!(
                        "appindicator pre-check failed (flatpak={}), attempting tray setup anyway",
                        is_flatpak()
                    );
                }

                run_on_tray(|| {
                    let tray = TrayIconBuilder::new()
                        .icon(
                            app.default_window_icon()
                                .expect("Failed to get default window icon")
                                .clone(),
                        )
                        .menu(&menu)
                        .on_menu_event(|app, event| match event.id.as_ref() {
                            "open" => {
                                #[cfg(target_os = "linux")]
                                {
                                    // Resume webview rendering after showing
                                    app_emit!(app, "window_visibility_change", ());
                                }

                                app.get_window("main")
                                    .expect("Failed to get main window")
                                    .show()
                                    .expect("Failed to show window");
                            }
                            "quit" => {
                                app.exit(0);
                            }

                            _ => {
                                warn!("menu event not handled: {:?}", event.id);
                            }
                        })
                        .build(app);

                    if let Err(e) = tray {
                        warn!("failed to set up system tray icon, disabling tray: {e}");
                        TRAY_DISABLED.store(true, Ordering::Relaxed);
                    }
                });

                {
                    let mut db_handle = borrow_db_mut_checked();
                    if let Some(original) = db_handle.prev_database.take() {
                        let canonicalised = match original.canonicalize() {
                            Ok(o) => o,
                            Err(_) => original,
                        };
                        warn!(
                            "Database corrupted. Original file at {}",
                            canonicalised.display()
                        );
                        app.dialog()
                            .message(format!(
                                "Database corrupted. A copy has been saved at: {}",
                                canonicalised.display()
                            ))
                            .title("Database corrupted")
                            .show(|_| {});
                    }
                }

                let scheduler_handle = app.handle().clone();
                tokio::spawn(async move { scheduler_task(scheduler_handle).await });
            });

            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("object", move |_ctx, request, responder| {
            tauri::async_runtime::spawn(async move {
                fetch_object_wrapper(request, responder).await;
            });
        })
        .register_asynchronous_uri_scheme_protocol("server", |_ctx, request, responder| {
            tauri::async_runtime::spawn(async move {
                handle_server_proto_wrapper(request, responder).await;
            });
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                run_on_tray(|| {
                    // Pause webview rendering before hiding to prevent idle CPU usage
                    #[cfg(target_os = "linux")]
                    {
                        let _ = window.app_handle().emit("window_visibility_change", ());
                    }

                    window.hide().expect("Failed to hide window in tray");
                    api.prevent_close();
                });
            }
        })
        .build(tauri::generate_context!())
        .expect("error while running tauri application");

    app.run(|_app_handle, event| {
        if let RunEvent::ExitRequested { code, api, .. } = event {
            run_on_tray(|| {
                if code.is_none() {
                    api.prevent_exit();
                }
            });
        }
    });
}

static TRAY_DISABLED: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "linux")]
fn is_flatpak() -> bool {
    env::var("FLATPAK_ID").is_ok()
        || env::var("container").is_ok_and(|v| v == "flatpak")
        || Path::new("/.flatpak-info").exists()
}

#[cfg(not(target_os = "linux"))]
fn is_flatpak() -> bool {
    false
}

#[cfg(target_os = "linux")]
fn tray_icon_supported() -> bool {
    // Soname variants across distros (ayatana is the maintained fork,
    // libappindicator is the legacy name, some distros drop the "3" suffix).
    const SONAMES: &[&str] = &[
        "libayatana-appindicator3.so.1",
        "libappindicator3.so.1",
        "libayatana-appindicator.so.1",
        "libappindicator.so.1",
        "libayatana-appindicator3.so",
        "libappindicator3.so",
    ];

    // Explicit paths for environments where dlopen's default search
    // path doesn't cover the library location (notably Flatpak sandboxes
    // and distros with non-standard lib dirs).
    const EXPLICIT_PATHS: &[&str] = &[
        "/usr/lib/x86_64-linux-gnu/libayatana-appindicator3.so.1",
        "/usr/lib/x86_64-linux-gnu/libappindicator3.so.1",
        "/usr/lib64/libayatana-appindicator3.so.1",
        "/usr/lib64/libappindicator3.so.1",
        "/usr/lib/libayatana-appindicator3.so.1",
        "/usr/lib/libappindicator3.so.1",
        "/app/lib/libayatana-appindicator3.so.1",
        "/app/lib/libappindicator3.so.1",
        "/app/lib/x86_64-linux-gnu/libayatana-appindicator3.so.1",
        "/app/lib/x86_64-linux-gnu/libappindicator3.so.1",
        "/run/host/usr/lib64/libayatana-appindicator3.so.1",
        "/run/host/usr/lib64/libappindicator3.so.1",
        "/run/host/usr/lib/x86_64-linux-gnu/libayatana-appindicator3.so.1",
        "/run/host/usr/lib/x86_64-linux-gnu/libappindicator3.so.1",
    ];

    let found = SONAMES
        .iter()
        .chain(EXPLICIT_PATHS.iter())
        .any(|name| unsafe { libloading::Library::new(name) }.is_ok());

    if !found {
        debug!(
            "appindicator library not found (flatpak={}), searched {} sonames + {} paths",
            is_flatpak(),
            SONAMES.len(),
            EXPLICIT_PATHS.len()
        );
    }

    found
}

#[cfg(not(target_os = "linux"))]
fn tray_icon_supported() -> bool {
    true
}

fn run_on_tray<T: FnOnce()>(f: T) {
    if TRAY_DISABLED.load(Ordering::Relaxed) {
        return;
    }
    (f)();
}

pub async fn receive_handshake(app: AppHandle, path: String) {
    // Tell the app we're processing
    app_emit!(&app, "auth/processing", ());

    let handshake_result = receive_handshake_logic(&app, path).await;
    if let Err(e) = handshake_result {
        warn!("error with authentication: {e}");
        app_emit!(&app, "auth/failed", e.to_string());
        return;
    }

    let app_state = app.state::<Mutex<AppState>>();

    let (app_status, user) = auth::setup().await;

    {
        let mut state_lock = app_state.lock();

        state_lock.status = app_status;
        state_lock.user = user;

        let _ = clear_cached_object("collections");
        let _ = clear_cached_object("library");
    }

    if app_status == AppStatus::SignedIn
        && let Err(error) = sync_pending_playtime().await
    {
        warn!("failed to sync pending playtime after authentication: {error}");
    }

    app_emit!(&app, "auth/finished", ());
}

async fn receive_handshake_logic(app: &AppHandle, path: String) -> Result<(), RemoteAccessError> {
    let path_chunks: Vec<&str> = path.split('/').collect();
    if path_chunks.len() != 3 {
        app_emit!(app, "auth/failed", ());
        return Err(RemoteAccessError::HandshakeFailed(
            "failed to parse token".to_string(),
        ));
    }

    let base_url = {
        let handle = borrow_db_checked();
        Url::parse(handle.base_url.as_str())?
    };

    let client_id = path_chunks.get(1).ok_or_else(|| {
        RemoteAccessError::HandshakeFailed("Failed to get client id from path".to_string())
    })?;
    let token = path_chunks.get(2).ok_or_else(|| {
        RemoteAccessError::HandshakeFailed("Failed to get token from path".to_string())
    })?;
    let body = HandshakeRequestBody::new((client_id).to_string(), (token).to_string());

    let endpoint = base_url.join("/api/v1/client/auth/handshake")?;
    let client = DROP_CLIENT_ASYNC.clone();
    let response = client.post(endpoint).json(&body).send().await?;
    debug!("handshake responded with {}", response.status().as_u16());
    if !response.status().is_success() {
        return Err(RemoteAccessError::InvalidResponse(response.json().await?));
    }
    let response_struct: HandshakeResponse = response.json().await?;

    {
        let mut handle = borrow_db_mut_checked();
        handle.auth = Some(response_struct.into());
    }

    let web_token = {
        let header = generate_authorization_header();
        let token = client
            .post(base_url.join("/api/v1/client/user/webtoken")?)
            .header("Authorization", header)
            .send()
            .await?;

        token.text().await?
    };
    let mut handle = borrow_db_mut_checked();
    if let Some(auth) = handle.auth.as_mut() {
        auth.web_token = Some(web_token);
    } else {
        return Err(RemoteAccessError::HandshakeFailed(
            "auth state missing after handshake".to_string(),
        ));
    }

    Ok(())
}

#[cfg(test)]
mod tray_tests {
    use super::*;

    #[test]
    fn test_is_flatpak_returns_bool() {
        // Should not panic; returns false in non-Flatpak environments
        let _ = is_flatpak();
    }

    #[test]
    fn test_tray_icon_supported_returns_bool() {
        // Should not panic regardless of library availability
        let _ = tray_icon_supported();
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn test_is_flatpak_false_without_env() {
        // In a non-Flatpak test environment, should return false
        // (unless the test itself runs inside Flatpak)
        if env::var("FLATPAK_ID").is_err() && !Path::new("/.flatpak-info").exists() {
            assert!(!is_flatpak());
        }
    }

    #[test]
    fn test_run_on_tray_when_enabled() {
        TRAY_DISABLED.store(false, Ordering::Relaxed);
        let mut called = false;
        run_on_tray(|| {
            called = true;
        });
        assert!(called);
    }

    #[test]
    fn test_run_on_tray_when_disabled() {
        TRAY_DISABLED.store(true, Ordering::Relaxed);
        let mut called = false;
        run_on_tray(|| {
            called = true;
        });
        assert!(!called);
        TRAY_DISABLED.store(false, Ordering::Relaxed);
    }
}
