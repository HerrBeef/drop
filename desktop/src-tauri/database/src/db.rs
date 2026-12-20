use std::{
    path::PathBuf,
    sync::{Arc, LazyLock},
};

use keyring::Entry;
use log::{info, warn};

use crate::interface::DatabaseInterface;

pub static DB: LazyLock<DatabaseInterface> = LazyLock::new(DatabaseInterface::set_up_database);

#[cfg(not(debug_assertions))]
static DATA_ROOT_PREFIX: &str = "drop";
#[cfg(debug_assertions)]
static DATA_ROOT_PREFIX: &str = "drop-debug";

pub static DATA_ROOT_DIR: LazyLock<Arc<PathBuf>> = LazyLock::new(|| {
    Arc::new(
        dirs::data_dir()
            .expect("Failed to get data dir")
            .join(DATA_ROOT_PREFIX),
    )
});

fn generate_random_key() -> [u8; 32] {
    let mut buffer = [0u8; 32];
    rand::fill(&mut buffer);
    buffer
}

fn load_or_create_key() -> [u8; 32] {
    // Try the system keyring first
    if let Ok(entry) = Entry::new("drop", "database_key") {
        match entry.get_secret() {
            Ok(secret) if secret.len() == 32 => {
                let mut key = [0u8; 32];
                key.copy_from_slice(&secret);
                return key;
            }
            Ok(_) => {
                warn!("Keyring secret has unexpected length, regenerating");
            }
            Err(_) => {
                // No existing secret, generate and store a new one
                let key = generate_random_key();
                if let Err(e) = entry.set_secret(&key) {
                    warn!("Failed to store key in keyring: {e}, falling back to file");
                } else {
                    info!("Created new database key in keyring");
                    return key;
                }
            }
        }
    } else {
        warn!("Keyring unavailable, falling back to file-based key storage");
    }

    // Fall back to file-based storage in the data directory
    let key_path = DATA_ROOT_DIR.join(".db_key");
    if key_path.exists() {
        if let Ok(data) = std::fs::read(&key_path) {
            if data.len() == 32 {
                let mut key = [0u8; 32];
                key.copy_from_slice(&data);
                return key;
            }
            warn!("Key file has unexpected length, regenerating");
        }
    }

    let key = generate_random_key();
    if let Err(e) = std::fs::write(&key_path, &key) {
        warn!("Failed to write key file: {e}");
    } else {
        info!("Created new database key in file storage");
    }
    key
}

pub(crate) static KEY_IV: LazyLock<([u8; 16], [u8; 16])> = LazyLock::new(|| {
    let full_key = load_or_create_key();
    let mut key = [0u8; 16];
    let mut iv = [0u8; 16];
    key.copy_from_slice(&full_key[0..16]);
    iv.copy_from_slice(&full_key[16..32]);
    (key, iv)
});
