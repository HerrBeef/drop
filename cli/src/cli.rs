use clap::{Args, Parser, Subcommand, ValueEnum};

use crate::{commands::connect::config_option::ConfigOptionCli, interactive_variable};

#[derive(Parser)]
#[command(version, about, long_about = None)]
pub struct Cli {
    #[command(subcommand)]
    pub command: Commands,

    /// Specify data file path
    #[arg(short, long)]
    pub data: Option<String>,
}

#[derive(Subcommand)]
pub enum Commands {
    /// Configures downpour endpoints
    Connect {
        #[arg(short, long)]
        name: Option<String>,
        #[command(subcommand)]
        option: ConfigOptionCli,
    },
    /// Uploads new game version to depot
    Upload {
        #[clap(flatten)]
        info: UploadInfoCli,
        #[arg(short, long)]
        /// Alias of a given connection
        name: Option<String>,
    },
}

#[derive(Args)]
pub struct UploadInfo {
    pub path: String,
    pub game_id: String,
    pub version_id: String,
}
#[derive(Args)]
pub struct UploadInfoCli {
    /// Relative path to new version files
    #[arg(short, long, default_value_t = String::from("."))]
    pub path: String,
    /// ID of game to attach to
    #[arg(short, long)]
    pub game_id: Option<String>,
    /// Version ID to attach to
    #[arg(short, long)]
    pub version_id: Option<String>,
}
impl UploadInfoCli {
    pub fn interactive_configure(self) -> UploadInfo {
        let path = self.path;
        interactive_variable!(self, game_id, "Game ID");
        interactive_variable!(self, version_id, "Version ID");
        UploadInfo {
            path,
            game_id,
            version_id,
        }
    }
}

#[derive(ValueEnum, Copy, Clone, Debug, PartialEq, Eq)]
pub enum UploadStyle {
    S3,
}
#[cfg(test)]
mod tests {
    use super::*;
    use clap::Parser;

    #[test]
    fn cli_parse_connect_with_s3_subcommand() {
        let cli = Cli::try_parse_from([
            "downpour",
            "connect",
            "s3",
            "my-key",
            "my-secret",
            "https://example.com",
            "us-east-1",
            "my-bucket",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Connect { name, option } => {
                assert!(name.is_none());
                assert!(matches!(option, ConfigOptionCli::S3(_)));
            }
            _ => panic!("Expected Connect command"),
        }
    }

    #[test]
    fn cli_parse_connect_with_name() {
        let cli = Cli::try_parse_from([
            "downpour",
            "connect",
            "--name",
            "my-connection",
            "s3",
            "my-key",
            "my-secret",
            "https://example.com",
            "us-east-1",
            "my-bucket",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Connect { name, .. } => {
                assert_eq!(name, Some("my-connection".to_string()));
            }
            _ => panic!("Expected Connect command"),
        }
    }

    #[test]
    fn cli_parse_connect_with_s3_root() {
        let cli = Cli::try_parse_from([
            "downpour",
            "connect",
            "s3",
            "my-key",
            "my-secret",
            "https://example.com",
            "us-east-1",
            "my-bucket",
            "/data/root",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Connect { option, .. } => {
                assert!(matches!(option, ConfigOptionCli::S3(_)));
            }
            _ => panic!("Expected Connect command"),
        }
    }

    #[test]
    fn cli_parse_upload_with_all_fields() {
        let cli = Cli::try_parse_from([
            "downpour",
            "upload",
            "--path",
            "/tmp/game",
            "--game-id",
            "game-123",
            "--version-id",
            "v1.0.0",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Upload { info, name } => {
                assert_eq!(info.path, "/tmp/game");
                assert_eq!(info.game_id, Some("game-123".to_string()));
                assert_eq!(info.version_id, Some("v1.0.0".to_string()));
                assert!(name.is_none());
            }
            _ => panic!("Expected Upload command"),
        }
    }

    #[test]
    fn cli_parse_upload_with_default_path() {
        let cli = Cli::try_parse_from([
            "downpour",
            "upload",
            "--game-id",
            "game-123",
            "--version-id",
            "v1.0.0",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Upload { info, .. } => {
                assert_eq!(info.path, ".");
            }
            _ => panic!("Expected Upload command"),
        }
    }

    #[test]
    fn cli_parse_upload_with_name() {
        let cli = Cli::try_parse_from([
            "downpour",
            "upload",
            "--game-id",
            "game-123",
            "--version-id",
            "v1.0.0",
            "--name",
            "my-connection",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Upload { name, .. } => {
                assert_eq!(name, Some("my-connection".to_string()));
            }
            _ => panic!("Expected Upload command"),
        }
    }

    #[test]
    fn cli_parse_upload_without_optional_fields_succeeds() {
        let cli = Cli::try_parse_from(["downpour", "upload"]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        match cli.unwrap().command {
            Commands::Upload { info, .. } => {
                assert_eq!(info.path, ".");
                assert!(info.game_id.is_none());
                assert!(info.version_id.is_none());
            }
            _ => panic!("Expected Upload command"),
        }
    }

    #[test]
    fn cli_parse_no_command_fails() {
        let result = Cli::try_parse_from(["downpour"]);
        assert!(result.is_err());
    }

    #[test]
    fn cli_parse_invalid_command_fails() {
        let result = Cli::try_parse_from(["downpour", "invalid-command"]);
        assert!(result.is_err());
    }

    #[test]
    fn cli_parse_with_data_flag() {
        let cli = Cli::try_parse_from([
            "downpour",
            "--data",
            "/tmp/data.json",
            "upload",
            "--game-id",
            "game-123",
            "--version-id",
            "v1.0.0",
        ]);
        assert!(cli.is_ok(), "Parse error: {:?}", cli.err());
        assert_eq!(cli.unwrap().data, Some("/tmp/data.json".to_string()));
    }

    #[test]
    fn upload_style_value_enum() {
        use clap::ValueEnum;
        let style = UploadStyle::from_str("s3", true).unwrap();
        assert_eq!(style, UploadStyle::S3);
    }

    #[test]
    fn upload_style_to_possible_value() {
        use clap::ValueEnum;
        let value = UploadStyle::S3.to_possible_value().unwrap();
        assert_eq!(value.get_name(), "s3");
    }
}
