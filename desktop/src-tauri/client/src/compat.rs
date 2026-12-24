use std::sync::LazyLock;

use crate::umu::UMU_LAUNCHER;

pub static COMPAT_INFO: LazyLock<Option<CompatInfo>> = LazyLock::new(create_new_compat_info);

#[derive(Clone)]
pub struct CompatInfo {
    pub umu_installed: bool,
}

fn create_new_compat_info() -> Option<CompatInfo> {
    #[cfg(target_os = "windows")]
    return None;

    let has_umu_installed = UMU_LAUNCHER.is_some();
    Some(CompatInfo {
        umu_installed: has_umu_installed,
    })
}
