use database::platform::Platform;
use database::{RedistributableInfo, RedistributablePlatformInfo};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RedistributableSourceType {
    Server,
    Url,
    Manual,
}

impl From<&str> for RedistributableSourceType {
    fn from(value: &str) -> Self {
        match value.to_lowercase().as_str() {
            "server" => Self::Server,
            "url" => Self::Url,
            "manual" => Self::Manual,
            _ => Self::Url,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RedistributableInstallMode {
    Native,
    ProtonPrefix,
}

impl From<&str> for RedistributableInstallMode {
    fn from(value: &str) -> Self {
        match value.to_lowercase().as_str() {
            "native" => Self::Native,
            "proton-prefix" | "protonprefix" => Self::ProtonPrefix,
            _ => Self::Native,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RedistributableDetectionType {
    File,
    Registry,
    Command,
    ProtonFile,
}

impl From<&str> for RedistributableDetectionType {
    fn from(value: &str) -> Self {
        match value.to_lowercase().as_str() {
            "file" => Self::File,
            "registry" => Self::Registry,
            "command" => Self::Command,
            "proton-file" | "protonfile" => Self::ProtonFile,
            _ => Self::File,
        }
    }
}

/// A redistributable paired with its platform-specific configuration
#[derive(Clone, Debug)]
pub struct ResolvedRedistributable {
    pub info: RedistributableInfo,
    pub config: RedistributablePlatformInfo,
}

impl ResolvedRedistributable {
    pub fn source_type(&self) -> RedistributableSourceType {
        RedistributableSourceType::from(self.config.source_type.as_str())
    }

    pub fn install_mode(&self) -> RedistributableInstallMode {
        RedistributableInstallMode::from(self.config.install_mode.as_str())
    }

    pub fn detection_type(&self) -> RedistributableDetectionType {
        RedistributableDetectionType::from(self.config.detection_type.as_str())
    }
}

/// Filter redistributables to only those matching the target platform,
/// paired with their platform-specific configuration.
pub fn resolve_for_platform(
    redistributables: &[RedistributableInfo],
    platform: Platform,
) -> Vec<ResolvedRedistributable> {
    redistributables
        .iter()
        .filter_map(|info| {
            info.platforms
                .iter()
                .find(|p| p.platform == platform)
                .map(|config| ResolvedRedistributable {
                    info: info.clone(),
                    config: config.clone(),
                })
        })
        .collect()
}
