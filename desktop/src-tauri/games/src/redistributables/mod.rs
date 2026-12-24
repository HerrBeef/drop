pub mod detect;
pub mod install;
pub mod manager;
pub mod native;
pub mod types;

pub use manager::RedistributableManager;
pub use types::{
    RedistributableDetectionType, RedistributableInstallMode, RedistributablePackageFormat,
    RedistributableSourceType, ResolvedRedistributable, resolve_for_platform,
};
