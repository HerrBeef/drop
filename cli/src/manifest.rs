use std::{collections::HashMap, path::Path};

use async_trait::async_trait;
use droplet_rs::manifest::{Manifest, ManifestWriterFactory, generate_manifest_rusty};
use indicatif::{ProgressBar, ProgressStyle};
use log::info;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWrite;

#[derive(Serialize, Deserialize)]
pub struct DepotManifest {
    content: HashMap<String, DepotManifestGameData>,
}
#[derive(Serialize, Deserialize)]
struct DepotManifestGameData {
    version_id: String,
    compression: CompressionOption,
}
#[derive(Serialize, Deserialize)]
pub enum CompressionOption {
    None,
    Gzip,
    Zstd,
}
impl DepotManifest {
    pub fn new() -> Self {
        Self {
            content: HashMap::new(),
        }
    }
    pub fn append(&mut self, game_id: String, version_id: String, compression: CompressionOption) {
        self.content.insert(
            game_id,
            DepotManifestGameData {
                version_id,
                compression,
            },
        );
    }
}

pub struct ClosureFactory<Writer, Factory, Closer>
where
    Writer: AsyncWrite + Unpin,
    Factory: AsyncFn(String) -> Writer,
    Closer: AsyncFn(Writer),
{
    writer: Factory,
    closer: Closer,
}

#[async_trait]
impl<
    W: AsyncWrite + Unpin + Send + Sync,
    F: AsyncFn(String) -> W + Send + Sync + 'static,
    C: AsyncFn(W) + Send + Sync,
> ManifestWriterFactory for ClosureFactory<W, F, C>
where
    for<'a> F::CallRefFuture<'a>: Send,
    for<'b> C::CallRefFuture<'b>: Send,
{
    type Writer = W;

    async fn create(&self, id: String) -> anyhow::Result<Self::Writer> {
        let func = &self.writer;
        let output = func(id).await;
        Ok(output)
    }
    async fn close(&self, writer: Self::Writer) -> anyhow::Result<()> {
        let func = &self.closer;
        func(writer).await;
        Ok(())
    }
}

impl<
    W: AsyncWrite + Unpin + Send + Sync,
    F: AsyncFn(String) -> W + Send + Sync + 'static,
    C: AsyncFn(W) + Sync,
> ClosureFactory<W, F, C>
where
    for<'a> F::CallRefFuture<'a>: Send,
    for<'b> C::CallRefFuture<'b>: Send,
{
    pub fn new(f: F, c: C) -> Self {
        Self {
            writer: f,
            closer: c,
        }
    }
}

pub async fn generate_v2_manifest<Factory>(dir: &Path, factory: Factory) -> anyhow::Result<Manifest>
where
    Factory: ManifestWriterFactory,
{
    let progress_bar = ProgressBar::new(10_000).with_style(
        ProgressStyle::default_bar()
            .template("[{elapsed_precise}] [ETA {eta}] {bar} {percent_precise}%")
            .unwrap(),
    );

    generate_manifest_rusty(
        dir,
        |progress| {
            let progress_int = (progress * 100f32).round() as u64;
            progress_bar.set_position(progress_int);
        },
        |log| progress_bar.suspend(|| info!("{}", log)),
        Some(&factory),
        None,
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn depot_manifest_new_is_empty() {
        let manifest = DepotManifest::new();
        let json = serde_json::to_string(&manifest).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(parsed["content"].as_object().unwrap().is_empty());
    }

    #[test]
    fn depot_manifest_append_adds_entry() {
        let mut manifest = DepotManifest::new();
        manifest.append(
            "game-1".to_string(),
            "v1.0.0".to_string(),
            CompressionOption::None,
        );
        let json = serde_json::to_string(&manifest).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        let content = parsed["content"].as_object().unwrap();
        assert_eq!(content.len(), 1);
        assert!(content.contains_key("game-1"));
        assert_eq!(content["game-1"]["version_id"], "v1.0.0");
    }

    #[test]
    fn depot_manifest_append_overwrites_existing() {
        let mut manifest = DepotManifest::new();
        manifest.append(
            "game-1".to_string(),
            "v1.0.0".to_string(),
            CompressionOption::None,
        );
        manifest.append(
            "game-1".to_string(),
            "v2.0.0".to_string(),
            CompressionOption::Gzip,
        );
        let json = serde_json::to_string(&manifest).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        let content = parsed["content"].as_object().unwrap();
        assert_eq!(content.len(), 1);
        assert_eq!(content["game-1"]["version_id"], "v2.0.0");
    }

    #[test]
    fn depot_manifest_multiple_games() {
        let mut manifest = DepotManifest::new();
        manifest.append(
            "game-1".to_string(),
            "v1".to_string(),
            CompressionOption::None,
        );
        manifest.append(
            "game-2".to_string(),
            "v2".to_string(),
            CompressionOption::Gzip,
        );
        manifest.append(
            "game-3".to_string(),
            "v3".to_string(),
            CompressionOption::Zstd,
        );
        let json = serde_json::to_string(&manifest).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed["content"].as_object().unwrap().len(), 3);
    }

    #[test]
    fn compression_option_serialization_roundtrip() {
        let options = vec![
            CompressionOption::None,
            CompressionOption::Gzip,
            CompressionOption::Zstd,
        ];
        for option in options {
            let json = serde_json::to_string(&option).unwrap();
            let deserialized: CompressionOption = serde_json::from_str(&json).unwrap();
            let json2 = serde_json::to_string(&deserialized).unwrap();
            assert_eq!(json, json2);
        }
    }

    #[test]
    fn depot_manifest_serialization_roundtrip() {
        let mut manifest = DepotManifest::new();
        manifest.append(
            "game-1".to_string(),
            "v1".to_string(),
            CompressionOption::Zstd,
        );
        let json = serde_json::to_string(&manifest).unwrap();
        let deserialized: DepotManifest = serde_json::from_str(&json).unwrap();
        let json2 = serde_json::to_string(&deserialized).unwrap();
        assert_eq!(json, json2);
    }
}
