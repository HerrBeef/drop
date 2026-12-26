# Quick Settings Tile Setup

## Overview

The Headwater Android client provides a Quick Settings tile for quick access to
download controls from the Android notification shade.

## Tile States

| State | Icon | Label | Description |
|-------|------|-------|-------------|
| Active | `ic_qs_download_active` | "Downloading (N downloads)" | Downloads are running |
| Paused | `ic_qs_download_paused` | "Paused (N paused)" | Downloads are paused |
| Idle | `ic_qs_download_idle` | "Downloads" | No active downloads |

## Android Manifest Configuration

To register the QS tile, add the following service to `AndroidManifest.xml`:

```xml
<service
    android:name=".HeadwaterTileService"
    android:icon="@drawable/ic_qs_download_idle"
    android:label="@string/qs_tile_label"
    android:permission="android.permission.BIND_QUICK_SETTINGS_TILE"
    android:exported="true">
    <intent-filter>
        <action android:name="android.service.quicksettings.action.QS_TILE" />
    </intent-filter>
</service>
```

## TileService Implementation (Kotlin)

The native `TileService` class needs to be created in the Android project.
Here's a reference implementation:

```kotlin
package org.headwateross.client.android

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class HeadwaterTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        updateTile()
    }

    override fun onClick() {
        super.onClick()
        // Toggle pause/resume via JNI call to Rust backend
        toggleDownloads()
        updateTile()
    }

    private fun updateTile() {
        val tile = qsTile ?: return
        // Query state from Rust backend via JNI
        val state = getTileStateFromRust()
        tile.state = state.tileState
        tile.label = state.label
        tile.subtitle = state.subtitle
        tile.updateTile()
    }

    private external fun getTileStateFromRust(): TileState
    private external fun toggleDownloads()
}
```

## Architecture

```
┌──────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Quick Settings   │────▶│  TileService     │────▶│  JNI Bridge     │
│  Panel (user tap) │     │  (Kotlin)        │     │  (qs_tile_      │
└──────────────────┘     └──────────────────┘     │   bridge.rs)    │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  QsTileManager  │
                                                   │  (state, label) │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Tauri Commands │
                                                   │  (qstile.rs)    │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Frontend       │
                                                   │  (useQsTile)    │
                                                   └─────────────────┘
```

## Usage

### From Rust (Tauri commands)

```rust
// Get current tile state
let state = qs_tile_get_state(state)?;

// Toggle pause (from tile tap)
let paused = qs_tile_toggle_pause(state)?;

// Update download summary
qs_tile_update_summary(state, summary)?;
```

### From Frontend (Vue composable)

```typescript
const { tileState, isPaused, togglePause, updateSummary } = useQsTile();

// Get current state
const state = await getState();

// Toggle pause
await togglePause();

// Update when downloads change
await updateSummary({
  activeCount: 2,
  pausedCount: 0,
  queuedCount: 1,
  totalBytes: 10000,
  downloadedBytes: 5000,
});
```

## Icon Resources

The following drawable resources need to be added to the Android project:

- `ic_qs_download_active.xml` — Download icon with active indicator
- `ic_qs_download_paused.xml` — Download icon with pause indicator
- `ic_qs_download_idle.xml` — Standard download icon

## Security Considerations

- Tile actions require user interaction (tap)
- No sensitive data is exposed in the tile label
- Pause/resume only affects downloads, not other app state
