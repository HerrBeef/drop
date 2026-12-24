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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RedistributablePackageFormat {
    Tar,
    Deb,
    Rpm,
    AppImage,
}

impl RedistributablePackageFormat {
    pub fn parse(value: Option<&str>) -> Result<Option<Self>, String> {
        match value.map(|value| value.to_lowercase()) {
            None => Ok(None),
            Some(value) if value == "tar" => Ok(Some(Self::Tar)),
            Some(value) if value == "deb" => Ok(Some(Self::Deb)),
            Some(value) if value == "rpm" => Ok(Some(Self::Rpm)),
            Some(value) if value == "appimage" => Ok(Some(Self::AppImage)),
            Some(value) => Err(format!("unsupported package format: {value}")),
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

/// Filter redistributables to the configuration matching both the game target
/// and the host operating system. Configs saved before hostPlatform was
/// introduced default to their target platform.
pub fn resolve_for_platform(
    redistributables: &[RedistributableInfo],
    target_platform: Platform,
    host_platform: Platform,
) -> Vec<ResolvedRedistributable> {
    redistributables
        .iter()
        .filter_map(|info| {
            info.platforms
                .iter()
                .find(|p| {
                    p.platform == target_platform
                        && p.host_platform.unwrap_or(p.platform) == host_platform
                })
                .map(|config| ResolvedRedistributable {
                    info: info.clone(),
                    config: config.clone(),
                })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(
        target: Platform,
        host: Option<Platform>,
        detection_value: &str,
    ) -> RedistributablePlatformInfo {
        RedistributablePlatformInfo {
            platform: target,
            host_platform: host,
            source_type: "url".into(),
            download_url: Some("https://example.com/installer.exe".into()),
            object_id: None,
            sha256: None,
            size: None,
            install_command: "\"{file}\" /quiet".into(),
            install_mode: "native".into(),
            package_format: None,
            detection_type: "file".into(),
            detection_value: detection_value.into(),
        }
    }

    fn info(platforms: Vec<RedistributablePlatformInfo>) -> RedistributableInfo {
        RedistributableInfo {
            id: "redist-1".into(),
            name: "Test runtime".into(),
            version: "1".into(),
            publisher: "Test".into(),
            description: "Test".into(),
            required: true,
            platforms,
        }
    }

    #[test]
    fn selects_config_for_target_and_host() {
        let redistributables = vec![info(vec![
            config(Platform::Windows, Some(Platform::Windows), "windows"),
            config(Platform::Windows, Some(Platform::Linux), "linux"),
        ])];

        let resolved = resolve_for_platform(&redistributables, Platform::Windows, Platform::Linux);

        assert_eq!(resolved.len(), 1);
        assert_eq!(resolved[0].config.detection_value, "linux");
    }

    #[test]
    fn missing_host_defaults_to_target_platform() {
        let redistributables = vec![info(vec![config(Platform::Windows, None, "legacy")])];

        assert_eq!(
            resolve_for_platform(&redistributables, Platform::Windows, Platform::Windows,).len(),
            1
        );
        assert!(
            resolve_for_platform(&redistributables, Platform::Windows, Platform::Linux,).is_empty()
        );
    }

    #[test]
    fn does_not_mix_target_platforms() {
        let redistributables = vec![info(vec![config(
            Platform::Linux,
            Some(Platform::Linux),
            "linux-native",
        )])];

        assert!(
            resolve_for_platform(&redistributables, Platform::Windows, Platform::Linux,).is_empty()
        );
    }
}
