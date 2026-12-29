use clap::Subcommand;
use opendal::{Operator, layers::LoggingLayer};
use serde::{Deserialize, Serialize};

use crate::{
    commands::connect::s3::{S3Config, S3ConfigCli},
    operator_builder::OperatorBuilder,
};

#[derive(Subcommand, Clone)]
pub enum ConfigOptionCli {
    // Connect to any S3-compatible endpoint
    S3(S3ConfigCli),
}
#[derive(Serialize, Deserialize, Clone)]
pub enum ConfigOption {
    S3(S3Config),
}

impl ConfigOption {
    pub fn build(&self) -> anyhow::Result<Operator> {
        let ConfigOption::S3(s3_config) = self;
        Ok(s3_config.build()?.layer(LoggingLayer::default()))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use clap::Parser;

    #[derive(Parser)]
    struct TestCli {
        #[command(subcommand)]
        option: ConfigOptionCli,
    }

    #[test]
    fn config_option_cli_parse_s3() {
        let cli = TestCli::try_parse_from([
            "test",
            "s3",
            "my-key",
            "my-secret",
            "https://example.com",
            "us-east-1",
            "my-bucket",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        assert!(matches!(cli.unwrap().option, ConfigOptionCli::S3(_)));
    }

    #[test]
    fn config_option_cli_parse_s3_with_root() {
        let cli = TestCli::try_parse_from([
            "test",
            "s3",
            "my-key",
            "my-secret",
            "https://example.com",
            "us-east-1",
            "my-bucket",
            "/data",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        assert!(matches!(cli.unwrap().option, ConfigOptionCli::S3(_)));
    }

    #[test]
    fn config_option_cli_invalid_variant_fails() {
        let result = TestCli::try_parse_from(["test", "invalid"]);
        assert!(result.is_err());
    }
}
