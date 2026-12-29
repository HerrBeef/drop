use clap::Args;
use opendal::Operator;
use serde::{Deserialize, Serialize};

use crate::{
    commands::connect::{config_option::ConfigOption, configurable::Configure},
    interactive_variable,
    operator_builder::OperatorBuilder,
};

#[derive(Args, Clone)]
pub struct S3ConfigCli {
    key_id: Option<String>,
    secret_key: Option<String>,
    endpoint: Option<String>,
    region: Option<String>,
    bucket_name: Option<String>,
    root: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct S3Config {
    key_id: String,
    secret_key: String,
    endpoint: String,
    region: String,
    bucket_name: String,
    root: Option<String>,
}

impl Configure for S3ConfigCli {
    async fn configure(self, name: &mut Option<String>) -> anyhow::Result<ConfigOption> {
        interactive_variable!(self, key_id, "S3 Key ID");
        interactive_variable!(self, secret_key, "S3 Secret Key");
        interactive_variable!(self, region, "S3 Region");
        interactive_variable!(self, bucket_name, "S3 Bucket Name");
        interactive_variable!(self, endpoint, "S3 Endpoint");
        if name.is_none() {
            *name = Some(endpoint.clone());
        }
        Ok(ConfigOption::S3(S3Config {
            secret_key,
            key_id,
            region,
            bucket_name,
            endpoint,
            root: self.root,
        }))
    }
}

impl OperatorBuilder for S3Config {
    fn build(&self) -> anyhow::Result<Operator> {
        let builder = opendal::services::S3::default()
            .access_key_id(&self.key_id)
            .secret_access_key(&self.secret_key)
            .region(&self.region)
            .endpoint(&self.endpoint)
            .root(self.root.as_deref().unwrap_or("/"))
            .bucket(&self.bucket_name)
            .disable_config_load();

        let op: Operator = Operator::new(builder)?;

        Ok(op)
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn s3_config_serialization_roundtrip() {
        let config = S3Config {
            key_id: "test-key".to_string(),
            secret_key: "test-secret".to_string(),
            endpoint: "https://s3.example.com".to_string(),
            region: "us-east-1".to_string(),
            bucket_name: "test-bucket".to_string(),
            root: Some("/root".to_string()),
        };
        let json = serde_json::to_string(&config).unwrap();
        let deserialized: S3Config = serde_json::from_str(&json).unwrap();
        assert_eq!(deserialized.key_id, config.key_id);
        assert_eq!(deserialized.secret_key, config.secret_key);
        assert_eq!(deserialized.endpoint, config.endpoint);
        assert_eq!(deserialized.region, config.region);
        assert_eq!(deserialized.bucket_name, config.bucket_name);
        assert_eq!(deserialized.root, config.root);
    }

    #[test]
    fn s3_config_without_root() {
        let config = S3Config {
            key_id: "key".to_string(),
            secret_key: "secret".to_string(),
            endpoint: "https://s3.example.com".to_string(),
            region: "eu-west-1".to_string(),
            bucket_name: "bucket".to_string(),
            root: None,
        };
        let json = serde_json::to_string(&config).unwrap();
        let deserialized: S3Config = serde_json::from_str(&json).unwrap();
        assert!(deserialized.root.is_none());
    }

    #[test]
    fn s3_config_deserialize_from_json() {
        let json = r#"{
            "key_id": "my-key",
            "secret_key": "my-secret",
            "endpoint": "https://s3.example.com",
            "region": "us-west-2",
            "bucket_name": "my-bucket",
            "root": "/data"
        }"#;
        let config: S3Config = serde_json::from_str(json).unwrap();
        assert_eq!(config.key_id, "my-key");
        assert_eq!(config.secret_key, "my-secret");
        assert_eq!(config.endpoint, "https://s3.example.com");
        assert_eq!(config.region, "us-west-2");
        assert_eq!(config.bucket_name, "my-bucket");
        assert_eq!(config.root, Some("/data".to_string()));
    }

    #[test]
    fn s3_config_clone() {
        let config = S3Config {
            key_id: "key".to_string(),
            secret_key: "secret".to_string(),
            endpoint: "https://s3.example.com".to_string(),
            region: "us-east-1".to_string(),
            bucket_name: "bucket".to_string(),
            root: None,
        };
        let cloned = config.clone();
        assert_eq!(cloned.key_id, config.key_id);
        assert_eq!(cloned.bucket_name, config.bucket_name);
    }
}
