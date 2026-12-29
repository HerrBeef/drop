use std::{
    collections::HashMap,
    sync::Arc,
    task::Poll,
};

use axum::{
    Json,
    body::Body,
    extract::State,
    http::{HeaderMap, HeaderValue},
    response::IntoResponse,
};
use bytes::BufMut;
use reqwest::{StatusCode, header::CONTENT_TYPE};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::io::Write;
use tokio::io::AsyncRead;
use tokio_util::io::ReaderStream;

use crate::{server::download::fetch_instance_games, state::AppState};

pub async fn healthcheck() -> StatusCode {
    StatusCode::OK
}

#[derive(Deserialize)]
pub struct InvalidateBody {
    game: String,
    version: String,
}

pub async fn invalidate(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<InvalidateBody>,
) -> StatusCode {
    state.context_cache.remove(&(payload.game, payload.version));
    StatusCode::OK
}

struct SpeedtestStream {
    remaining: usize,
}

impl SpeedtestStream {
    pub fn new() -> Self {
        SpeedtestStream {
            remaining: 1024 * 1024 * 50,
        }
    }
    fn content_length(&self) -> usize {
        self.remaining
    }
}
const ZERO: [u8; 1024] = [0u8; _];
impl AsyncRead for SpeedtestStream {
    fn poll_read(
        mut self: std::pin::Pin<&mut Self>,
        _cx: &mut std::task::Context<'_>,
        buf: &mut tokio::io::ReadBuf<'_>,
    ) -> Poll<std::io::Result<()>> {
        if self.remaining > 0 {
            let mut writer = buf.writer();

            let to_write = ZERO.len().min(self.remaining);
            let amount = writer.write(&ZERO[..to_write]);
            match amount {
                Ok(amount) => self.remaining -= amount,
                Err(err) => return Poll::Ready(Err(err)),
            }
        }
        Poll::Ready(Ok(()))
    }
}

pub async fn speedtest() -> Result<impl IntoResponse, StatusCode> {
    let speedtest = SpeedtestStream::new();
    let ct = speedtest.content_length();
    let speedtest_stream = ReaderStream::new(speedtest);
    let body = Body::from_stream(speedtest_stream);

    let mut headers = HeaderMap::new();
    headers.insert("Content-Type", "application/octet-stream".parse().unwrap());
    headers.insert("Content-Length", ct.into());

    Ok((headers, body))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GameData {
    version_id: String,
    compression: String,
}

#[derive(Serialize)]
struct Manifest {
    content: HashMap<String, Vec<GameData>>,
}

pub async fn manifest(State(state): State<Arc<AppState>>) -> Result<impl IntoResponse, StatusCode> {
    let games = fetch_instance_games(&state).await?;

    let mut content = HashMap::new();
    for game in games {
        content.insert(
            game.id,
            game.versions
                .into_iter()
                .map(|v| GameData {
                    version_id: v.version_id,
                    compression: "none".to_owned(),
                })
                .collect::<Vec<GameData>>(),
        );
    }

    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));

    Ok((headers, json!(Manifest { content }).to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::pin::pin;
    use std::task::{Context, Poll};
    use tokio::io::ReadBuf;

    #[tokio::test]
    async fn healthcheck_returns_ok() {
        let result = healthcheck().await;
        assert_eq!(result, StatusCode::OK);
    }

    #[test]
    fn speedtest_stream_new_has_50mb() {
        let stream = SpeedtestStream::new();
        assert_eq!(stream.remaining, 1024 * 1024 * 50);
        assert_eq!(stream.content_length(), 1024 * 1024 * 50);
    }

    #[test]
    fn speedtest_stream_content_length_matches_remaining() {
        let stream = SpeedtestStream::new();
        assert_eq!(stream.content_length(), stream.remaining);
    }

    #[tokio::test]
    async fn speedtest_stream_poll_read_fills_with_zeros() {
        let stream = SpeedtestStream::new();
        let mut buf = [0xFFu8; 2048];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(stream);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));

        let filled = read_buf.filled();
        assert!(!filled.is_empty());
        assert!(filled.iter().all(|&b| b == 0));
    }

    #[tokio::test]
    async fn speedtest_stream_poll_read_decrements_remaining() {
        let stream = SpeedtestStream::new();
        let initial_remaining = stream.remaining;
        let mut buf = [0u8; 1024];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(stream);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let _ = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(st.remaining < initial_remaining);
    }

    #[tokio::test]
    async fn speedtest_stream_poll_read_respects_buffer_size() {
        let stream = SpeedtestStream::new();
        let mut buf = [0u8; 512];
        let mut read_buf = ReadBuf::new(&mut buf);

        let mut st = pin!(stream);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));
        assert!(read_buf.filled().len() <= 512);
    }

    #[tokio::test]
    async fn speedtest_stream_eventually_exhausts() {
        let mut stream = SpeedtestStream::new();
        stream.remaining = 100;

        let mut st = pin!(stream);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        // Read until exhausted
        let mut total_read = 0usize;
        loop {
            let mut buf = [0u8; 1024];
            let mut read_buf = ReadBuf::new(&mut buf);
            let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
            assert!(matches!(result, Poll::Ready(Ok(()))));
            let filled = read_buf.filled().len();
            if filled == 0 {
                break;
            }
            total_read += filled;
            // Safety: prevent infinite loop
            if total_read > 200 {
                break;
            }
        }
        assert_eq!(st.remaining, 0);
    }

    #[tokio::test]
    async fn speedtest_stream_remaining_never_underflows() {
        let mut stream = SpeedtestStream::new();
        stream.remaining = 10;

        let mut st = pin!(stream);
        let waker = std::task::Waker::noop();
        let mut cx = Context::from_waker(waker);

        // Read with a buffer larger than remaining
        let mut buf = [0u8; 4096];
        let mut read_buf = ReadBuf::new(&mut buf);
        let result = st.as_mut().poll_read(&mut cx, &mut read_buf);
        assert!(matches!(result, Poll::Ready(Ok(()))));

        // Should only write `remaining` bytes, not underflow
        assert_eq!(read_buf.filled().len(), 10);
        assert_eq!(st.remaining, 0);

        // Next read should return 0 bytes (EOF)
        let mut buf2 = [0u8; 4096];
        let mut read_buf2 = ReadBuf::new(&mut buf2);
        let result2 = st.as_mut().poll_read(&mut cx, &mut read_buf2);
        assert!(matches!(result2, Poll::Ready(Ok(()))));
        assert_eq!(read_buf2.filled().len(), 0);
        assert_eq!(st.remaining, 0);
    }

    #[test]
    fn invalidate_body_deserialize() {
        let json = r#"{"game": "game-123", "version": "v1.0.0"}"#;
        let body: InvalidateBody = serde_json::from_str(json).unwrap();
        assert_eq!(body.game, "game-123");
        assert_eq!(body.version, "v1.0.0");
    }

    #[test]
    fn game_data_serialize_camel_case() {
        let data = GameData {
            version_id: "v1.0.0".to_string(),
            compression: "none".to_string(),
        };
        let json = serde_json::to_string(&data).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed["versionId"], "v1.0.0");
        assert_eq!(parsed["compression"], "none");
    }

    #[test]
    fn manifest_serialize() {
        let mut content = HashMap::new();
        content.insert(
            "game-1".to_string(),
            vec![GameData {
                version_id: "v1.0.0".to_string(),
                compression: "none".to_string(),
            }],
        );
        let manifest = Manifest { content };
        let json = serde_json::to_string(&manifest).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert!(parsed["content"].is_object());
        assert!(parsed["content"]["game-1"].is_array());
    }
}
