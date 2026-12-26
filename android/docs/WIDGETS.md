# Home Screen Widgets Setup

## Overview

The Headwater Android client provides home screen widgets for quick access to
recently played games and download status.

## Available Widgets

| Widget | Provider | Description |
|--------|----------|-------------|
| Continue Playing | `ContinuePlayingWidgetProvider` | Shows last played game with launch button |
| Download Status | `DownloadStatusWidgetProvider` | Shows download progress and status |

## Android Manifest Configuration

Add the following receivers to `AndroidManifest.xml`:

```xml
<!-- Continue Playing Widget -->
<receiver
    android:name=".ContinuePlayingWidgetProvider"
    android:exported="true">
    <intent-filter>
        <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
    </intent-filter>
    <meta-data
        android:name="android.appwidget.provider"
        android:resource="@xml/widget_continue_playing_info" />
</receiver>

<!-- Download Status Widget -->
<receiver
    android:name=".DownloadStatusWidgetProvider"
    android:exported="true">
    <intent-filter>
        <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
    </intent-filter>
    <meta-data
        android:name="android.appwidget.provider"
        android:resource="@xml/widget_download_status_info" />
</receiver>
```

## Widget Provider Info (res/xml/)

### widget_continue_playing_info.xml
```xml
<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_continue_playing"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
```

### widget_download_status_info.xml
```xml
<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="80dp"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:updatePeriodMillis="300000"
    android:initialLayout="@layout/widget_download_status"
    android:resizeMode="horizontal"
    android:widgetCategory="home_screen" />
```

## Architecture

```
┌──────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Home Screen      │────▶│  AppWidgetProvider│────▶│  JNI Bridge     │
│  (widget tap)     │     │  (Kotlin)        │     │  (widget_       │
└──────────────────┘     └──────────────────┘     │   bridge.rs)    │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  WidgetManager  │
                                                   │  (data, state)  │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Tauri Commands │
                                                   │  (widgets.rs)   │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Frontend       │
                                                   │  (useWidgets)   │
                                                   └─────────────────┘
```

## Usage

### From Rust (Tauri commands)

```rust
// Set continue playing game
widgets_set_continue_playing_game(
    state,
    "game-123".into(),
    "My Game".into(),
    "com.example.game".into(),
    3600, // 1 hour playtime
)?;

// Update download status
widgets_update_download_status(state, DownloadStatusData {
    active_count: 2,
    total_bytes: 10000,
    downloaded_bytes: 5000,
    ..Default::default()
})?;
```

### From Frontend (Vue composable)

```typescript
const {
  continuePlaying,
  downloadStatus,
  setContinuePlayingGame,
  updateDownloadStatus,
} = useWidgets();

// Set continue playing
await setContinuePlayingGame("game-123", "My Game", "com.example.game", 3600);

// Update download status
await updateDownloadStatus({
  activeCount: 2,
  pausedCount: 0,
  queuedCount: 1,
  totalBytes: 10000,
  downloadedBytes: 5000,
  currentGameName: "My Game",
  isPaused: false,
});
```

## Widget Layouts (res/layout/)

### widget_continue_playing.xml
The layout should include:
- Game icon (ImageView)
- Game name (TextView)
- Last played time (TextView)
- Playtime summary (TextView)
- Launch button (Button/ImageButton)

### widget_download_status.xml
The layout should include:
- Status label (TextView) — "2 downloading", "Paused", etc.
- Progress bar (ProgressBar)
- Progress percentage (TextView)
- Current game name (TextView)

## Update Triggers

Widgets should be updated when:
- A game is launched (update Continue Playing)
- A play session ends (update Continue Playing playtime)
- Download state changes (update Download Status)
- Download progress updates (update Download Status progress)
