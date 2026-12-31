pub mod data {
    use std::{hash::Hash, path::PathBuf};

    use serde::{Deserialize, Serialize};

    // NOTE: Within each version, you should NEVER use these types.
    // Declare it using the actual version that it is from, i.e. v1::Settings rather than just Settings from here

    pub type Database = v1::Database;
    pub type GameVersion = v1::GameVersion;
    pub type Settings = v1::Settings;
    pub type DatabaseAuth = v1::DatabaseAuth;
    pub type PendingPlaytimeSession = v1::PendingPlaytimeSession;

    pub type GameDownloadStatus = v1::GameDownloadStatus;
    pub type InstalledGameType = v1::InstalledGameType;
    pub type ApplicationTransientStatus = v1::ApplicationTransientStatus;
    /**
     * Need to be universally accessible by the ID, and the version is just a couple sprinkles on top
     */
    pub type DownloadableMetadata = v1::DownloadableMetadata;
    pub type DownloadType = v1::DownloadType;
    pub type DatabaseApplications = v1::DatabaseApplications;
    pub type UserConfiguration = v1::UserConfiguration;
    pub type RedistributableStatus = v1::RedistributableStatus;
    pub type RedistributableBehavior = v1::RedistributableBehavior;
    pub type GameRedistributableState = v1::GameRedistributableState;
    pub type RedistributableInfo = v1::RedistributableInfo;
    pub type RedistributablePlatformInfo = v1::RedistributablePlatformInfo;
    pub type PostInstallScript = v1::PostInstallScript;
    pub type PostInstallScriptState = v1::PostInstallScriptState;
    pub type PostInstallScriptStatus = v1::PostInstallScriptStatus;
    pub type PostInstallBehavior = v1::PostInstallBehavior;
    pub type SetupConfiguration = v1::SetupConfiguration;
    pub type SetupState = v1::SetupState;
    pub type SetupStatus = v1::SetupStatus;
    pub type UninstallConfiguration = v1::UninstallConfiguration;

    use std::collections::HashMap;

    impl PartialEq for DownloadableMetadata {
        fn eq(&self, other: &Self) -> bool {
            self.id == other.id && self.download_type == other.download_type
        }
    }
    impl Hash for DownloadableMetadata {
        fn hash<H: std::hash::Hasher>(&self, state: &mut H) {
            self.id.hash(state);
            self.download_type.hash(state);
        }
    }

    #[derive(Serialize, Deserialize)]
    enum DatabaseVersionEnum {
        V0_4_0 { database: v1::Database },
    }

    pub struct DatabaseVersionSerializable(pub(crate) Database);

    impl Serialize for DatabaseVersionSerializable {
        fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
        where
            S: serde::Serializer,
        {
            // Always serialize to latest version
            DatabaseVersionEnum::V0_4_0 {
                database: self.0.clone(),
            }
            .serialize(serializer)
        }
    }

    impl<'de> Deserialize<'de> for DatabaseVersionSerializable {
        fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
        where
            D: serde::Deserializer<'de>,
        {
            Ok(match DatabaseVersionEnum::deserialize(deserializer)? {
                DatabaseVersionEnum::V0_4_0 { database } => DatabaseVersionSerializable(database),
            })
        }
    }

    mod v1 {
        use serde_with::serde_as;
        use std::{collections::HashMap, path::PathBuf};

        use crate::platform::Platform;

        use super::{Deserialize, Serialize};

        fn default_template() -> UserConfiguration {
            UserConfiguration {
                launch_template: "{}".to_owned(),
                override_proton_path: None,
                override_handler: None,
                enable_updates: false,
                manual_launch_executable: false,
            }
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct UserConfiguration {
            pub launch_template: String,
            pub override_proton_path: Option<String>,
            #[serde(default)]
            pub override_handler: Option<String>,
            pub enable_updates: bool,
            #[serde(default)]
            pub manual_launch_executable: bool,
        }

        impl Default for UserConfiguration {
            fn default() -> Self {
                default_template()
            }
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct GameVersion {
            pub game_id: String,
            pub version_id: String,

            pub display_name: Option<String>,
            pub version_path: String,

            pub only_setup: bool,

            pub version_index: usize,
            pub delta: bool,

            #[serde(default = "default_template")]
            pub user_configuration: UserConfiguration,

            pub launches: Vec<LaunchConfiguration>,
            pub setups: Vec<SetupConfiguration>,

            #[serde(default)]
            pub redistributables: Vec<RedistributableInfo>,

            #[serde(default)]
            pub post_install_scripts: Vec<PostInstallScript>,

            #[serde(default)]
            pub uninstall_configurations: Vec<UninstallConfiguration>,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct RedistributableInfo {
            pub id: String,
            pub name: String,
            pub version: String,
            pub publisher: String,
            pub description: String,
            pub required: bool,
            #[serde(default)]
            pub platforms: Vec<RedistributablePlatformInfo>,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct RedistributablePlatformInfo {
            pub platform: Platform,
            #[serde(default)]
            pub host_platform: Option<Platform>,
            pub source_type: String,
            pub download_url: Option<String>,
            pub object_id: Option<String>,
            pub sha256: Option<String>,
            pub size: Option<String>,
            pub install_command: String,
            pub install_mode: String,
            #[serde(default)]
            pub package_format: Option<String>,
            pub detection_type: String,
            pub detection_value: String,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct LaunchConfiguration {
            pub launch_id: String,

            pub name: String,
            pub command: String,
            pub platform: Platform,
            pub umu_id_override: Option<String>,

            pub emulator: Option<LaunchConfigurationEmulator>,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        /**
         * This is intended to be used to look up the actual launch configuration that we store elsewhere
         */
        pub struct LaunchConfigurationEmulator {
            pub launch_id: String,
            pub game_id: String,
            pub version_id: String,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct SetupConfiguration {
            #[serde(default)]
            pub setup_id: String,
            pub command: String,
            pub platform: Platform,
            #[serde(default = "default_setup_host_platform")]
            pub host_platform: Platform,
            #[serde(default)]
            pub install_mode: String,
            #[serde(default)]
            pub position: usize,
        }

        fn default_setup_host_platform() -> Platform {
            Platform::HOST
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct PostInstallScript {
            pub script_id: String,
            pub command: String,
            pub platform: Platform,
            pub host_platform: Platform,
            pub install_mode: String,
            pub position: usize,
            pub required: bool,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct UninstallConfiguration {
            pub uninstall_id: String,
            pub command: String,
            pub platform: Platform,
            pub host_platform: Platform,
            pub install_mode: String,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct PostInstallScriptState {
            pub script_id: String,
            pub version_id: String,
            pub fingerprint: String,
            pub status: PostInstallScriptStatus,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct SetupState {
            pub setup_id: String,
            pub version_id: String,
            pub fingerprint: String,
            pub status: SetupStatus,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub enum SetupStatus {
            Completed,
            Failed { reason: String },
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub enum PostInstallScriptStatus {
            Completed,
            Failed { reason: String },
        }

        #[derive(Serialize, Deserialize, Clone, Debug)]
        #[serde(rename_all = "camelCase")]
        pub struct Settings {
            pub autostart: bool,
            pub max_download_threads: usize,
            pub force_offline: bool, // ... other settings ...
            #[serde(default)]
            pub redistributable_behavior: RedistributableBehavior,
            #[serde(default)]
            pub post_install_behavior: PostInstallBehavior,
        }
        impl Default for Settings {
            fn default() -> Self {
                Self {
                    autostart: false,
                    max_download_threads: 4,
                    force_offline: false,
                    redistributable_behavior: RedistributableBehavior::default(),
                    post_install_behavior: PostInstallBehavior::default(),
                }
            }
        }

        #[derive(Serialize, Clone, Deserialize, Debug)]
        #[serde(tag = "type")]
        pub enum InstalledGameType {
            SetupRequired,
            Installed,
            PartiallyInstalled {
                #[serde(skip)]
                configuration: UserConfiguration,
            },
        }

        #[derive(Serialize, Clone, Deserialize, Debug)]
        #[serde(tag = "type")]
        pub enum GameDownloadStatus {
            Remote {},
            Installed {
                install_type: InstalledGameType,
                version_id: String,
                install_dir: String,
                update_available: bool,
            },
        }
        // Stuff that shouldn't be synced to disk
        #[derive(Clone, Serialize, Deserialize, Debug)]
        #[serde(tag = "type")]
        pub enum ApplicationTransientStatus {
            Queued { version_id: String },
            Downloading { version_id: String },
            Uninstalling {},
            Updating { version_id: String },
            Validating { version_id: String },
            Running {},
            InstallingRedistributable { redistributable_id: String },
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub enum RedistributableStatus {
            NotInstalled,
            Downloading,
            Installing,
            Installed,
            Failed { reason: String },
            Skipped,
            ManualRequired,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Default)]
        #[serde(rename_all = "camelCase")]
        pub enum RedistributableBehavior {
            Auto,
            #[default]
            Ask,
            Never,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Default)]
        #[serde(rename_all = "camelCase")]
        pub enum PostInstallBehavior {
            Auto,
            #[default]
            Ask,
            Never,
        }

        #[derive(Serialize, Deserialize, Clone, Debug)]
        #[serde(rename_all = "camelCase")]
        pub struct GameRedistributableState {
            pub redistributable_id: String,
            pub status: RedistributableStatus,
            pub installed_at: Option<String>,
        }

        impl GameRedistributableState {
            pub fn new(redistributable_id: String) -> Self {
                Self {
                    redistributable_id,
                    status: RedistributableStatus::NotInstalled,
                    installed_at: None,
                }
            }
        }

        #[derive(serde::Serialize, Clone, Deserialize)]
        pub struct DatabaseAuth {
            pub private: String,
            pub cert: String,
            pub client_id: String,
            pub web_token: Option<String>,
        }

        #[derive(
            Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Clone, Copy,
        )]
        pub enum DownloadType {
            Game,
            Tool,
            Dlc,
            Mod,
        }

        #[derive(Debug, Eq, PartialOrd, Ord, Serialize, Deserialize, Clone)]
        #[serde(rename_all = "camelCase")]
        pub struct DownloadableMetadata {
            pub id: String,
            pub version: String,
            pub target_platform: Platform,
            pub download_type: DownloadType,
        }
        impl DownloadableMetadata {
            pub fn new(
                id: String,
                version: String,
                target_platform: Platform,
                download_type: DownloadType,
            ) -> Self {
                Self {
                    id,
                    version,
                    target_platform,
                    download_type,
                }
            }
        }

        #[serde_as]
        #[derive(Serialize, Clone, Deserialize, Default)]
        #[serde(rename_all = "camelCase")]
        pub struct DatabaseApplications {
            pub install_dirs: Vec<PathBuf>,
            // Guaranteed to exist if the game also exists in the app state map
            pub game_statuses: HashMap<String, GameDownloadStatus>,

            pub game_versions: HashMap<String, GameVersion>,
            pub installed_game_version: HashMap<String, DownloadableMetadata>,

            pub additional_proton_paths: Vec<String>,
            pub default_proton_path: Option<String>,

            #[serde(default)]
            pub redistributables: HashMap<String, Vec<GameRedistributableState>>,

            #[serde(default)]
            pub post_install_scripts: HashMap<String, Vec<PostInstallScriptState>>,

            #[serde(default)]
            pub setup_states: HashMap<String, Vec<SetupState>>,

            #[serde(skip)]
            pub transient_statuses: HashMap<DownloadableMetadata, ApplicationTransientStatus>,
        }

        #[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
        #[serde(rename_all = "camelCase")]
        pub struct PendingPlaytimeSession {
            pub id: String,
            pub game_id: String,
            pub client_id: String,
            pub seconds: u64,
        }

        impl PendingPlaytimeSession {
            pub fn new(id: String, game_id: String, client_id: String, seconds: u64) -> Self {
                Self {
                    id,
                    game_id,
                    client_id,
                    seconds,
                }
            }
        }

        #[derive(Serialize, Deserialize, Clone, Default)]
        pub struct Database {
            #[serde(default)]
            pub settings: Settings,
            pub auth: Option<DatabaseAuth>,
            pub base_url: String,
            pub applications: DatabaseApplications,
            pub cache_dir: PathBuf,
            #[serde(default)]
            pub pending_playtime: HashMap<String, u64>,
            #[serde(default)]
            pub pending_playtime_sessions: Vec<PendingPlaytimeSession>,

            #[serde(skip)]
            pub prev_database: Option<PathBuf>,
        }
    }

    impl Database {
        pub fn new<T: Into<PathBuf>>(
            games_base_dir: T,
            prev_database: Option<PathBuf>,
            cache_dir: PathBuf,
        ) -> Self {
            Self {
                applications: DatabaseApplications {
                    install_dirs: vec![games_base_dir.into()],
                    game_statuses: HashMap::new(),
                    game_versions: HashMap::new(),
                    installed_game_version: HashMap::new(),
                    transient_statuses: HashMap::new(),
                    additional_proton_paths: Vec::new(),
                    default_proton_path: None,
                    redistributables: HashMap::new(),
                    post_install_scripts: HashMap::new(),
                    setup_states: HashMap::new(),
                },
                prev_database,
                base_url: String::new(),
                auth: None,
                settings: Settings::default(),
                cache_dir,
                pending_playtime: HashMap::new(),
                pending_playtime_sessions: Vec::new(),
            }
        }

        pub fn queue_playtime_session(&mut self, session: PendingPlaytimeSession) {
            if session.seconds == 0
                || self
                    .pending_playtime_sessions
                    .iter()
                    .any(|pending| pending.id == session.id)
            {
                return;
            }
            self.pending_playtime_sessions.push(session);
        }

        pub fn complete_playtime_session(&mut self, session_id: &str) {
            self.pending_playtime_sessions
                .retain(|session| session.id != session_id);
        }
    }
    impl DatabaseAuth {
        pub fn new(
            private: String,
            cert: String,
            client_id: String,
            web_token: Option<String>,
        ) -> Self {
            Self {
                private,
                cert,
                client_id,
                web_token,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::data::{Database, GameVersion, PendingPlaytimeSession};

    fn version() -> GameVersion {
        GameVersion {
            game_id: "game".into(),
            version_id: "version".into(),
            display_name: None,
            version_path: String::new(),
            only_setup: false,
            version_index: 0,
            delta: false,
            user_configuration: Default::default(),
            launches: Vec::new(),
            setups: Vec::new(),
            redistributables: Vec::new(),
            post_install_scripts: Vec::new(),
            uninstall_configurations: Vec::new(),
        }
    }

    fn session(id: &str, seconds: u64) -> PendingPlaytimeSession {
        PendingPlaytimeSession::new(
            id.to_owned(),
            "game-1".to_owned(),
            "client-1".to_owned(),
            seconds,
        )
    }

    #[test]
    fn legacy_versions_default_to_no_uninstallers() {
        let serialized = ron::to_string(&version()).unwrap();
        let legacy = serialized
            .replace("uninstall_configurations:[],", "")
            .replace("uninstall_configurations:[]", "")
            .replace("uninstallConfigurations:[],", "")
            .replace("uninstallConfigurations:[]", "");
        assert_ne!(serialized, legacy);

        let restored: GameVersion = ron::from_str(&legacy).unwrap();
        assert!(restored.uninstall_configurations.is_empty());
    }

    #[test]
    fn playtime_sessions_are_queued_once() {
        let mut database = Database::default();

        database.queue_playtime_session(session("session-1", 30));
        database.queue_playtime_session(session("session-2", 45));
        database.queue_playtime_session(session("session-1", 99));
        database.queue_playtime_session(session("session-3", 0));

        assert_eq!(database.pending_playtime_sessions.len(), 2);
        assert_eq!(database.pending_playtime_sessions[0].seconds, 30);
        assert_eq!(database.pending_playtime_sessions[1].seconds, 45);
    }

    #[test]
    fn completing_a_session_preserves_other_sessions() {
        let mut database = Database::default();
        database.queue_playtime_session(session("session-1", 30));
        database.queue_playtime_session(session("session-2", 45));

        database.complete_playtime_session("session-1");

        assert_eq!(database.pending_playtime_sessions.len(), 1);
        assert_eq!(database.pending_playtime_sessions[0].id, "session-2");
    }

    #[test]
    fn playtime_sessions_survive_serialization() {
        let mut database = Database::default();
        database.queue_playtime_session(session("session-1", 90));

        let serialized = ron::to_string(&database).unwrap();
        let restored: Database = ron::from_str(&serialized).unwrap();

        assert_eq!(
            restored.pending_playtime_sessions,
            database.pending_playtime_sessions
        );
    }

    #[test]
    fn legacy_pending_playtime_is_preserved() {
        let mut database = Database::default();
        database.pending_playtime.insert("game-1".to_owned(), 75);
        let serialized = ron::to_string(&database).unwrap();
        let legacy = serialized
            .replace("pending_playtime_sessions:[],", "")
            .replace("pending_playtime_sessions:[]", "");
        assert_ne!(serialized, legacy);

        let restored: Database = ron::from_str(&legacy).unwrap();

        assert_eq!(restored.pending_playtime.get("game-1"), Some(&75));
        assert!(restored.pending_playtime_sessions.is_empty());
    }
}
