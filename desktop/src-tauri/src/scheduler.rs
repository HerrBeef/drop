use std::time::Duration;

use async_trait::async_trait;
use log::warn;
use tauri::AppHandle;
use tauri::Emitter;
use tokio::time;

use crate::updates::GameUpdater;
use ::games::library::sync_pending_playtime;

#[async_trait]
pub trait ScheduleTask {
    /// Returns how many minutes between calls
    fn timeframe(&mut self) -> usize;
    async fn call(&mut self) -> Result<(), anyhow::Error>;
}

struct TaskData {
    task: Box<dyn ScheduleTask + Send + Sync>,
    updates_since_call: usize,
}

struct PlaytimeSyncTask;

#[async_trait]
impl ScheduleTask for PlaytimeSyncTask {
    fn timeframe(&mut self) -> usize {
        5
    }

    async fn call(&mut self) -> Result<(), anyhow::Error> {
        sync_pending_playtime().await?;
        Ok(())
    }
}

/// Emits an event prompting the frontend to sync cloud saves.
/// The frontend handles the actual sync since it knows which paths to back up.
struct CloudSaveSyncTask {
    app_handle: AppHandle,
}

#[async_trait]
impl ScheduleTask for CloudSaveSyncTask {
    fn timeframe(&mut self) -> usize {
        15
    }

    async fn call(&mut self) -> Result<(), anyhow::Error> {
        let _ = self.app_handle.emit("cloud-saves-sync-needed", ());
        Ok(())
    }
}

pub async fn scheduler_task(app_handle: AppHandle) -> ! {
    let mut interval = time::interval(Duration::from_mins(1));
    interval.tick().await;

    let mut tasks = vec![
        TaskData {
            task: Box::new(GameUpdater::new()),
            updates_since_call: usize::MAX - 1,
        },
        TaskData {
            task: Box::new(PlaytimeSyncTask),
            updates_since_call: 0,
        },
        TaskData {
            task: Box::new(CloudSaveSyncTask {
                app_handle: app_handle.clone(),
            }),
            updates_since_call: 0,
        },
    ];

    loop {
        for task in &mut tasks {
            task.updates_since_call += 1;
            if task.task.timeframe() <= task.updates_since_call {
                let result = task.task.call().await;
                if let Err(err) = result {
                    warn!("background task returned error: {err:?}");
                }
                task.updates_since_call = 0;
            }
        }
        interval.tick().await;
    }
}
