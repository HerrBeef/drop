use crate::{
    commands::connect::{
        config_option::{ConfigOption, ConfigOptionCli},
        configurable::Configure,
        speedtest::{SPEEDTEST_PATH, Speedtest},
    },
    manifest::DepotManifest,
};
use dialoguer::{Confirm, theme::ColorfulTheme};
use futures::AsyncWriteExt;
use indicatif::{ProgressBar, ProgressStyle};
use log::{debug, info};
use opendal::Operator;
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, ops::Not};
use tokio_util::compat::FuturesAsyncWriteCompatExt;

const CONFIG_DIR: &str = "downpour/config.json";

#[derive(Serialize, Deserialize)]
pub struct Config {
    configurations: HashMap<String, ConfigOption>,
    active: Option<String>,
}
impl Config {
    pub fn new() -> Self {
        Self {
            configurations: HashMap::new(),
            active: None,
        }
    }
    pub fn exists(&self, name: &String) -> bool {
        self.configurations.contains_key(name)
    }
    pub fn save(&self) -> anyhow::Result<()> {
        let json = serde_json::to_string(self)?;
        let save_path = dirs::config_dir()
            .expect("Apparently your home directory doesn't exist") // Should probably formalise that error
            .join(CONFIG_DIR);
        fs::create_dir_all(save_path.parent().unwrap())?;
        fs::write(save_path, json)?;
        Ok(())
    }
    pub fn read() -> Self {
        let save_path = dirs::config_dir()
            .expect("Apparently your home directory doesn't exist") // Should probably formalise that error
            .join(CONFIG_DIR);
        if fs::exists(&save_path)
            .unwrap_or_else(|_| panic!("Could not read save path {:#?}", save_path))
        {
            serde_json::from_str(&fs::read_to_string(save_path).unwrap()).unwrap()
        } else {
            Config::new()
        }
    }
    pub fn add_item(&mut self, name: String, object: ConfigOption) {
        if matches!(object, ConfigOption::S3(..)) {
            self.active = Some(name.clone())
        }
        self.configurations.insert(name, object);
        self.save().expect("Failed to save config");
    }

    pub fn get_active(&self) -> Option<&ConfigOption> {
        if let Some(active) = &self.active {
            self.configurations.get(active)
        } else {
            None
        }
    }
    pub fn get<T: AsRef<str>>(&self, name: T) -> Option<&ConfigOption> {
        self.configurations.get(name.as_ref())
    }
}

pub async fn manage_configuration(
    config: &mut Config,
    name: Option<String>,
    option: ConfigOptionCli,
) -> anyhow::Result<()> {
    let mut name = name;
    if let Some(name) = &name
        && config.exists(name)
    {
        let confirm = Confirm::with_theme(&ColorfulTheme::default())
            .with_prompt(format!(
                "An entry already exists with the name \"{}\". Would you like to overwrite it?",
                name
            ))
            .interact()?;
        if !confirm {
            return Err(anyhow::anyhow!("User cancelled action"));
        }
    }
    let ConfigOptionCli::S3(s3_config_cli) = option;
    let config_option = s3_config_cli.clone().configure(&mut name).await?;
    let name = name.expect("Default name was not provided by ConfigOption. This is a bug");
    config.add_item(name, config_option.clone());
    let operator = config_option.build()?;

    generate_manifest(&operator).await?;
    info!("Finished uploading manifest");
    generate_speedtest(&operator).await?;
    info!("Finished uploading speedtest");
    Ok(())
}

async fn generate_speedtest(operator: &Operator) -> anyhow::Result<()> {
    // Workaround to operator.exists("...") also logging a 404 warning
    let lister = operator.list_with(SPEEDTEST_PATH).limit(1).await?;
    if lister.is_empty().not() {
        info!("Speedtest already exists on Depot. Skipping speedtest upload...");
        return Ok(());
    }
    let mut writer = operator
        .writer(SPEEDTEST_PATH)
        .await?
        .into_futures_async_write()
        .compat_write();

    let progress_bar = ProgressBar::new(10_000).with_style(
        ProgressStyle::default_bar()
            .template("[{elapsed_precise}] [ETA {eta}] {bar} {percent_precise}%")
            .unwrap(),
    );

    let mut reader = Speedtest::new(|progress| {
        let progress_int = (progress * 100f32).round() as u64;
        progress_bar.set_position(progress_int);
    });
    let written = tokio::io::copy(&mut reader, &mut writer).await?;
    progress_bar.finish();
    debug!("Wrote {} bytes to {:?}", written, operator.info());
    writer.into_inner().close().await?;
    debug!("Closed writer");
    Ok(())
}

async fn generate_manifest(operator: &Operator) -> anyhow::Result<()> {
    let lister = operator.list_with("manifest.json").limit(1).await?;
    if lister.is_empty().not() {
        info!("Manifest already exists on Depot. Skipping manifest upload...");
        return Ok(());
    }
    let data = DepotManifest::new();
    operator
        .write("manifest.json", serde_json::to_string(&data)?)
        .await?;

    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_new_is_empty() {
        let config = Config::new();
        assert!(config.get("nonexistent").is_none());
        assert!(config.get_active().is_none());
    }

    #[test]
    fn config_exists_returns_false_for_missing() {
        let config = Config::new();
        assert!(!config.exists(&"missing".to_string()));
    }

    #[test]
    fn config_serialization_roundtrip() {
        let config = Config::new();
        let json = serde_json::to_string(&config).unwrap();
        let deserialized: Config = serde_json::from_str(&json).unwrap();
        assert!(deserialized.get_active().is_none());
    }

    #[test]
    fn config_deserialize_from_json() {
        let json = r#"{
            "configurations": {
                "my-conn": {
                    "S3": {
                        "key_id": "key",
                        "secret_key": "secret",
                        "endpoint": "https://example.com",
                        "region": "us-east-1",
                        "bucket_name": "bucket",
                        "root": null
                    }
                }
            },
            "active": "my-conn"
        }"#;
        let config: Config = serde_json::from_str(json).unwrap();
        assert!(config.exists(&"my-conn".to_string()));
        assert!(config.get("my-conn").is_some());
        assert!(config.get_active().is_some());
    }

    #[test]
    fn config_deserialize_empty_configurations() {
        let json = r#"{
            "configurations": {},
            "active": null
        }"#;
        let config: Config = serde_json::from_str(json).unwrap();
        assert!(!config.exists(&"anything".to_string()));
        assert!(config.get_active().is_none());
    }

    #[test]
    fn config_deserialize_active_without_matching_config() {
        let json = r#"{
            "configurations": {},
            "active": "nonexistent"
        }"#;
        let config: Config = serde_json::from_str(json).unwrap();
        // active is set but points to a non-existent config
        assert!(config.get_active().is_none());
    }

    #[test]
    fn config_get_returns_none_for_missing() {
        let config = Config::new();
        assert!(config.get("missing").is_none());
    }

    #[test]
    fn config_get_active_returns_none_when_no_active() {
        let config = Config::new();
        assert!(config.get_active().is_none());
    }

    #[test]
    fn config_get_with_str_ref() {
        let json = r#"{
            "configurations": {
                "my-conn": {
                    "S3": {
                        "key_id": "key",
                        "secret_key": "secret",
                        "endpoint": "https://example.com",
                        "region": "us-east-1",
                        "bucket_name": "bucket",
                        "root": null
                    }
                }
            },
            "active": null
        }"#;
        let config: Config = serde_json::from_str(json).unwrap();
        // Test with &str
        assert!(config.get("my-conn").is_some());
        // Test with String
        assert!(config.get("my-conn").is_some());
        // Test with missing key
        assert!(config.get("missing").is_none());
    }

    #[test]
    fn config_multiple_configurations_deserialize() {
        let json = r#"{
            "configurations": {
                "conn-1": {
                    "S3": {
                        "key_id": "key1",
                        "secret_key": "secret1",
                        "endpoint": "https://example1.com",
                        "region": "us-east-1",
                        "bucket_name": "bucket1",
                        "root": null
                    }
                },
                "conn-2": {
                    "S3": {
                        "key_id": "key2",
                        "secret_key": "secret2",
                        "endpoint": "https://example2.com",
                        "region": "us-west-2",
                        "bucket_name": "bucket2",
                        "root": "/data"
                    }
                }
            },
            "active": "conn-2"
        }"#;
        let config: Config = serde_json::from_str(json).unwrap();
        assert!(config.exists(&"conn-1".to_string()));
        assert!(config.exists(&"conn-2".to_string()));
        assert!(config.get("conn-1").is_some());
        assert!(config.get("conn-2").is_some());
        assert!(config.get_active().is_some());
    }

    #[test]
    fn config_serialize_produces_valid_json() {
        let config = Config::new();
        let json = serde_json::to_string(&config).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(parsed["configurations"].is_object());
        assert!(parsed["active"].is_null());
    }
}
