use serde::{Deserialize, Serialize};
use std::fmt::{Display, Formatter};

#[derive(Eq, Hash, PartialEq, Serialize, Deserialize, Clone, Copy, Debug, PartialOrd, Ord)]
pub enum Platform {
    Windows,
    Linux,
    #[allow(non_camel_case_types)]
    macOS,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlatformParseError(pub String);

impl Display for PlatformParseError {
    fn fmt(&self, f: &mut Formatter<'_>) -> std::fmt::Result {
        write!(f, "Unknown platform: {}", self.0)
    }
}

impl std::error::Error for PlatformParseError {}

impl Platform {
    #[cfg(target_os = "windows")]
    pub const HOST: Platform = Self::Windows;
    #[cfg(target_os = "macos")]
    pub const HOST: Platform = Self::macOS;
    #[cfg(target_os = "linux")]
    pub const HOST: Platform = Self::Linux;

    pub fn is_case_sensitive(&self) -> bool {
        match self {
            Self::Windows | Self::macOS => false,
            Self::Linux => true,
        }
    }
}

impl TryFrom<&str> for Platform {
    type Error = PlatformParseError;

    fn try_from(value: &str) -> Result<Self, Self::Error> {
        match value.to_lowercase().trim() {
            "windows" => Ok(Self::Windows),
            "linux" => Ok(Self::Linux),
            "mac" | "macos" => Ok(Self::macOS),
            other => Err(PlatformParseError(other.to_string())),
        }
    }
}

impl TryFrom<whoami::Platform> for Platform {
    type Error = PlatformParseError;

    fn try_from(value: whoami::Platform) -> Result<Self, Self::Error> {
        match value {
            whoami::Platform::Windows => Ok(Platform::Windows),
            whoami::Platform::Linux => Ok(Platform::Linux),
            whoami::Platform::MacOS => Ok(Platform::macOS),
            platform => Err(PlatformParseError(format!(
                "Platform {} is not supported",
                platform
            ))),
        }
    }
}
