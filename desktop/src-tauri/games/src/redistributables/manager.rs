use std::path::{Path, PathBuf};

use database::platform::Platform;
use database::{
    Database, GameRedistributableState, RedistributableBehavior, RedistributableInfo,
    RedistributableStatus, borrow_db_checked, borrow_db_mut_checked,
};
use log::{debug, error, info, warn};
use remote::auth::generate_authorization_header;
use remote::requests::generate_url;
use remote::utils::DROP_CLIENT_ASYNC;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter as _};
use tokio::io::AsyncWriteExt;

use super::detect::detect_installed;
use super::install::{execute_install, get_redistributable_cache_dir};
use super::native::{valid_native_redistributable_id, valid_package_sha256};
use super::types::{
    RedistributablePackageFormat, RedistributableSourceType, ResolvedRedistributable,
    resolve_for_platform,
};

#[derive(Debug)]
pub enum RedistributableError {
    DownloadFailed(String),
    ChecksumMismatch,
    InstallFailed(String),
    Communication(String),
    Io(std::io::Error),
}

impl std::fmt::Display for RedistributableError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::DownloadFailed(msg) => write!(f, "Download failed: {msg}"),
            Self::ChecksumMismatch => write!(f, "SHA256 checksum mismatch"),
            Self::InstallFailed(msg) => write!(f, "Install failed: {msg}"),
            Self::Communication(msg) => write!(f, "Communication error: {msg}"),
            Self::Io(e) => write!(f, "IO error: {e}"),
        }
    }
}

impl std::error::Error for RedistributableError {}

impl From<std::io::Error> for RedistributableError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e)
    }
}

pub struct RedistributableManager {
    app_handle: AppHandle,
}

impl RedistributableManager {
    pub fn new(app_handle: AppHandle) -> Self {
        Self { app_handle }
    }

    /// Process all redistributables for a game after download completes.
    /// Returns true if all required redistributables are satisfied.
    pub async fn process_for_game(
        &self,
        game_id: &str,
        install_dir: &Path,
        target_platform: Platform,
        redistributables: &[RedistributableInfo],
    ) -> Result<bool, RedistributableError> {
        let resolved = resolve_for_platform(redistributables, target_platform, Platform::HOST);
        if resolved.is_empty() {
            return Ok(true);
        }

        let behavior = borrow_db_checked()
            .settings
            .redistributable_behavior
            .clone();

        info!(
            "processing {} redistributables for game {} with behavior {:?}",
            resolved.len(),
            game_id,
            behavior
        );

        let mut all_satisfied = true;

        for redist in &resolved {
            // Check if already detected as installed
            if detect_installed(&redist.config, game_id, install_dir, &redist.info.id) {
                info!(
                    "redistributable {} already installed, skipping",
                    redist.info.name
                );
                self.update_status(game_id, &redist.info.id, RedistributableStatus::Installed);
                continue;
            }

            // Handle based on behavior setting
            match behavior {
                RedistributableBehavior::Never => {
                    debug!(
                        "skipping redistributable {} due to Never behavior",
                        redist.info.name
                    );
                    self.update_status(game_id, &redist.info.id, RedistributableStatus::Skipped);
                    if redist.info.required {
                        all_satisfied = false;
                    }
                    continue;
                }
                RedistributableBehavior::Ask => {
                    self.emit_redistributable_required(game_id, redist);
                    self.update_status(
                        game_id,
                        &redist.info.id,
                        RedistributableStatus::ManualRequired,
                    );
                    if redist.info.required {
                        all_satisfied = false;
                    }
                    continue;
                }
                RedistributableBehavior::Auto => {}
            }

            // Handle based on source type
            match redist.source_type() {
                RedistributableSourceType::Manual => {
                    info!(
                        "redistributable {} requires manual installation",
                        redist.info.name
                    );
                    self.emit_redistributable_required(game_id, redist);
                    self.update_status(
                        game_id,
                        &redist.info.id,
                        RedistributableStatus::ManualRequired,
                    );
                    if redist.info.required {
                        all_satisfied = false;
                    }
                }
                RedistributableSourceType::Url | RedistributableSourceType::Server => {
                    match self
                        .download_and_install(game_id, install_dir, target_platform, redist)
                        .await
                    {
                        Ok(_) => {
                            self.update_status(
                                game_id,
                                &redist.info.id,
                                RedistributableStatus::Installed,
                            );
                        }
                        Err(e) => {
                            error!(
                                "failed to install redistributable {}: {}",
                                redist.info.name, e
                            );
                            self.update_status(
                                game_id,
                                &redist.info.id,
                                RedistributableStatus::Failed {
                                    reason: e.to_string(),
                                },
                            );
                            if redist.info.required {
                                all_satisfied = false;
                            }
                        }
                    }
                }
            }
        }

        Ok(all_satisfied)
    }

    /// Download and install a single redistributable
    async fn download_and_install(
        &self,
        game_id: &str,
        install_dir: &Path,
        target_platform: Platform,
        redist: &ResolvedRedistributable,
    ) -> Result<(), RedistributableError> {
        let package_format =
            RedistributablePackageFormat::parse(redist.config.package_format.as_deref())
                .map_err(RedistributableError::InstallFailed)?;
        if package_format.is_some() && !valid_native_redistributable_id(&redist.info.id) {
            return Err(RedistributableError::InstallFailed(
                "invalid redistributable ID".into(),
            ));
        }
        if package_format.is_some() && !valid_package_sha256(redist.config.sha256.as_deref()) {
            return Err(RedistributableError::InstallFailed(
                "a valid SHA-256 is required for built-in package formats".into(),
            ));
        }

        info!("downloading redistributable {}", redist.info.name);
        self.update_status(game_id, &redist.info.id, RedistributableStatus::Downloading);

        let installer_path = self.download_installer(game_id, redist).await?;

        if let Some(expected_sha) = &redist.config.sha256 {
            verify_checksum(&installer_path, expected_sha)?;
        }

        self.update_status(game_id, &redist.info.id, RedistributableStatus::Installing);

        let proton_path = {
            let db = borrow_db_checked();
            db.applications.default_proton_path.clone()
        };

        execute_install(
            &redist.config,
            &installer_path,
            install_dir,
            &redist.info.id,
            game_id,
            target_platform,
            proton_path.as_deref(),
        )
        .map_err(|e| RedistributableError::InstallFailed(e.to_string()))?;

        if !detect_installed(&redist.config, game_id, install_dir, &redist.info.id) {
            if package_format.is_some() {
                if let Err(error) = std::fs::remove_file(&installer_path) {
                    warn!(
                        "failed to clean up installer {}: {}",
                        installer_path.display(),
                        error
                    );
                }
                return Err(RedistributableError::InstallFailed(format!(
                    "redistributable {} install completed but detection still fails",
                    redist.info.name
                )));
            }
            warn!(
                "redistributable {} install completed but detection still fails",
                redist.info.name
            );
        }

        if let Err(e) = std::fs::remove_file(&installer_path) {
            warn!(
                "failed to clean up installer {}: {}",
                installer_path.display(),
                e
            );
        }

        info!(
            "successfully installed redistributable {}",
            redist.info.name
        );
        Ok(())
    }

    /// Download the installer file from server or URL
    async fn download_installer(
        &self,
        game_id: &str,
        redist: &ResolvedRedistributable,
    ) -> Result<PathBuf, RedistributableError> {
        let config = &redist.config;
        let cache_dir = get_redistributable_cache_dir();
        std::fs::create_dir_all(&cache_dir)?;

        let extension = config
            .download_url
            .as_ref()
            .and_then(|url| {
                url.rsplit('.')
                    .next()
                    .filter(|ext| ext.len() <= 5 && !ext.contains('/'))
            })
            .unwrap_or("bin");

        let filename = format!("{}_{}.{}", redist.info.id, game_id, extension);
        let dest_path = cache_dir.join(&filename);

        if dest_path.exists() {
            debug!("using cached installer at {}", dest_path.display());
            return Ok(dest_path);
        }

        let source_type = redist.source_type();
        let url = match source_type {
            RedistributableSourceType::Server => {
                let object_id = config.object_id.as_ref().ok_or_else(|| {
                    RedistributableError::DownloadFailed("no object_id for server source".into())
                })?;
                generate_url(&["/api/v1/object", object_id], &[])
                    .map_err(|e| RedistributableError::Communication(e.to_string()))?
            }
            RedistributableSourceType::Url => {
                let download_url = config.download_url.as_ref().ok_or_else(|| {
                    RedistributableError::DownloadFailed("no download_url for url source".into())
                })?;
                url::Url::parse(download_url)
                    .map_err(|e| RedistributableError::DownloadFailed(e.to_string()))?
            }
            RedistributableSourceType::Manual => {
                return Err(RedistributableError::DownloadFailed(
                    "manual source cannot be downloaded".into(),
                ));
            }
        };

        info!("downloading redistributable from {}", url);

        let client = DROP_CLIENT_ASYNC.clone();
        let mut request = client.get(url);

        if source_type == RedistributableSourceType::Server {
            request = request.header("Authorization", generate_authorization_header());
        }

        let response = request
            .send()
            .await
            .map_err(|e| RedistributableError::DownloadFailed(e.to_string()))?;

        if !response.status().is_success() {
            return Err(RedistributableError::DownloadFailed(format!(
                "HTTP {}",
                response.status()
            )));
        }

        let bytes = response
            .bytes()
            .await
            .map_err(|e| RedistributableError::DownloadFailed(e.to_string()))?;

        let mut file = tokio::fs::File::create(&dest_path).await?;
        file.write_all(&bytes).await?;
        file.flush().await?;

        info!(
            "downloaded {} bytes to {}",
            bytes.len(),
            dest_path.display()
        );

        Ok(dest_path)
    }

    /// Update the status of a redistributable for a game in the database
    fn update_status(
        &self,
        game_id: &str,
        redistributable_id: &str,
        status: RedistributableStatus,
    ) {
        let mut db = borrow_db_mut_checked();
        let states = db
            .applications
            .redistributables
            .entry(game_id.to_string())
            .or_default();

        if let Some(state) = states
            .iter_mut()
            .find(|s| s.redistributable_id == redistributable_id)
        {
            state.status = status.clone();
            if status == RedistributableStatus::Installed {
                state.installed_at = Some(now_iso_string());
            }
        } else {
            let mut state = GameRedistributableState::new(redistributable_id.to_string());
            state.status = status.clone();
            if status == RedistributableStatus::Installed {
                state.installed_at = Some(now_iso_string());
            }
            states.push(state);
        }

        debug!(
            "updated redistributable {} status for game {} to {:?}",
            redistributable_id, game_id, status
        );
    }

    /// Emit an event to the frontend that a redistributable requires attention
    fn emit_redistributable_required(&self, game_id: &str, redist: &ResolvedRedistributable) {
        let _ = self.app_handle.emit(
            "redistributable_required",
            serde_json::json!({
                "gameId": game_id,
                "redistributable": {
                    "id": redist.info.id,
                    "name": redist.info.name,
                    "version": redist.info.version,
                    "publisher": redist.info.publisher,
                    "description": redist.info.description,
                    "required": redist.info.required,
                },
            }),
        );
    }

    /// Get the current status of all redistributables for a game
    pub fn get_game_status(game_id: &str) -> Vec<GameRedistributableState> {
        borrow_db_checked()
            .applications
            .redistributables
            .get(game_id)
            .cloned()
            .unwrap_or_default()
    }

    /// Check if all required redistributables are installed for a game
    pub fn all_required_installed(
        game_id: &str,
        redistributables: &[RedistributableInfo],
        target_platform: Platform,
    ) -> bool {
        let database = borrow_db_checked();
        Self::all_required_installed_with_database(
            &database,
            game_id,
            redistributables,
            target_platform,
        )
    }

    pub fn all_required_installed_with_database(
        database: &Database,
        game_id: &str,
        redistributables: &[RedistributableInfo],
        target_platform: Platform,
    ) -> bool {
        let resolved = resolve_for_platform(redistributables, target_platform, Platform::HOST);
        let states = database
            .applications
            .redistributables
            .get(game_id)
            .cloned()
            .unwrap_or_default();

        for redist in &resolved {
            if !redist.info.required {
                continue;
            }
            let state = states
                .iter()
                .find(|s| s.redistributable_id == redist.info.id);
            match state {
                Some(s) if s.status == RedistributableStatus::Installed => continue,
                _ => return false,
            }
        }
        true
    }
}

fn now_iso_string() -> String {
    time::OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Iso8601::DEFAULT)
        .unwrap_or_default()
}

/// Verify SHA256 checksum of a file
fn verify_checksum(path: &Path, expected_sha256: &str) -> Result<(), RedistributableError> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    std::io::copy(&mut file, &mut hasher)?;
    let hash = hasher.finalize();
    let actual = hex::encode(hash);

    if actual.eq_ignore_ascii_case(expected_sha256) {
        debug!("checksum verified for {}", path.display());
        Ok(())
    } else {
        error!(
            "checksum mismatch for {}: expected {}, got {}",
            path.display(),
            expected_sha256,
            actual
        );
        Err(RedistributableError::ChecksumMismatch)
    }
}
