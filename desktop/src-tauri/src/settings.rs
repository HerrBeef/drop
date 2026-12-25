use std::{
    fs::create_dir_all,
    io::{Error, ErrorKind},
    path::{Path, PathBuf},
};

use database::{
    Settings, borrow_db_checked, borrow_db_mut_checked, db::DATA_ROOT_DIR, debug::SystemData,
};
use download_manager::error::DownloadManagerError;
use games::scan::scan_install_dirs;
use log::error;
use serde_json::Value;

// Will, in future, return disk/remaining size
// Just returns the directories that have been set up
#[tauri::command]
pub fn fetch_download_dir_stats() -> Vec<PathBuf> {
    let lock = borrow_db_checked();
    lock.applications.install_dirs.clone()
}

#[tauri::command]
pub fn delete_download_dir(index: usize) {
    let mut lock = borrow_db_mut_checked();
    lock.applications.install_dirs.remove(index);
}

#[tauri::command]
pub fn add_download_dir(
    new_dir: PathBuf,
    allow_non_empty: bool,
) -> Result<(), DownloadManagerError<()>> {
    // Check the new directory is all good
    let new_dir_path = Path::new(&new_dir);
    if new_dir_path.exists() {
        let dir_contents = new_dir_path.read_dir()?;
        if !allow_non_empty && dir_contents.count() != 0 {
            return Err(Error::new(
                ErrorKind::DirectoryNotEmpty,
                "Selected directory cannot contain any existing files",
            )
            .into());
        }
    } else {
        create_dir_all(new_dir_path)?;
    }

    // Add it to the dictionary
    let mut lock = borrow_db_mut_checked();
    if lock.applications.install_dirs.contains(&new_dir) {
        return Err(Error::new(
            ErrorKind::AlreadyExists,
            "Selected directory already exists in database",
        )
        .into());
    }
    lock.applications.install_dirs.push(new_dir);
    drop(lock);

    scan_install_dirs();

    Ok(())
}

#[tauri::command]
pub fn update_settings(new_settings: Value) {
    let mut db_lock = borrow_db_mut_checked();
    let mut current_settings =
        serde_json::to_value(db_lock.settings.clone()).expect("Failed to parse existing settings");
    let values = match new_settings.as_object() {
        Some(values) => values,
        None => {
            error!("Could not parse settings values into object");
            return;
        }
    };
    for (key, value) in values {
        current_settings[key] = value.clone();
    }
    let new_settings: Settings = match serde_json::from_value(current_settings) {
        Ok(settings) => settings,
        Err(e) => {
            error!("Could not parse settings with error {}", e);
            return;
        }
    };
    db_lock.settings = new_settings;
}
#[tauri::command]
pub fn fetch_settings() -> Settings {
    borrow_db_checked().settings.clone()
}
#[tauri::command]
pub fn fetch_system_data() -> Result<SystemData, String> {
    let db_handle = borrow_db_checked();
    let client_id = db_handle
        .auth
        .as_ref()
        .map(|a| a.client_id.clone())
        .ok_or_else(|| "Not authenticated".to_string())?;
    Ok(SystemData::new(
        client_id,
        db_handle.base_url.clone(),
        DATA_ROOT_DIR.to_string_lossy().to_string(),
        std::env::var("RUST_LOG").unwrap_or_else(|_| "info".to_string()),
    ))
}

#[cfg(test)]
mod tests {
    use database::{PostInstallBehavior, RedistributableBehavior, Settings};
    use serde_json::json;

    #[test]
    fn redistributable_behavior_matches_frontend_contract() {
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(value["redistributableBehavior"], json!("ask"));

        for (serialized, expected) in [
            ("auto", RedistributableBehavior::Auto),
            ("ask", RedistributableBehavior::Ask),
            ("never", RedistributableBehavior::Never),
        ] {
            value["redistributableBehavior"] = json!(serialized);
            let settings: Settings = serde_json::from_value(value.clone()).unwrap();
            assert_eq!(settings.redistributable_behavior, expected);
        }
    }

    #[test]
    fn post_install_behavior_matches_frontend_contract() {
        let mut value = serde_json::to_value(Settings::default()).unwrap();
        assert_eq!(value["postInstallBehavior"], json!("ask"));

        for (serialized, expected) in [
            ("auto", PostInstallBehavior::Auto),
            ("ask", PostInstallBehavior::Ask),
            ("never", PostInstallBehavior::Never),
        ] {
            value["postInstallBehavior"] = json!(serialized);
            let settings: Settings = serde_json::from_value(value.clone()).unwrap();
            assert_eq!(settings.post_install_behavior, expected);
        }
    }
}
