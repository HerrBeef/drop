# Android TV Support

## Overview

The Headwater Android client supports Android TV with Leanback UI,
D-pad navigation, and a 10-foot user interface optimized for living room use.

## Features

- **Leanback Launcher**: App appears in the Android TV launcher
- **D-pad Navigation**: Full navigation via TV remote (up/down/left/right/select/back)
- **10-Foot UI**: Larger text, simplified navigation, increased touch targets
- **TV Detection**: Automatic detection of Android TV devices
- **Focus Management**: Visual focus indicators for D-pad navigation

## Android Manifest Configuration

Add the following to `AndroidManifest.xml` for Leanback support:

```xml
<!-- Leanback feature declaration -->
<uses-feature
    android:name="android.software.leanback"
    android:required="false" />

<!-- Touchscreen not required for TV -->
<uses-feature
    android:name="android.hardware.touchscreen"
    android:required="false" />

<!-- Leanback launcher intent -->
<activity android:name=".MainActivity">
    <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
        <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
    </intent-filter>
</activity>
```

## Leanback Banner

Add a banner drawable for the TV launcher:

```xml
<!-- In AndroidManifest.xml application tag -->
<application
    android:banner="@drawable/tv_banner"
    ... />
```

The banner should be a 320x180dp image (xhdpi: 320x180px).

## D-pad Key Codes

| Key | Code | Direction |
|-----|------|-----------|
| DPAD_UP | 19 | Up |
| DPAD_DOWN | 20 | Down |
| DPAD_LEFT | 21 | Left |
| DPAD_RIGHT | 22 | Right |
| DPAD_CENTER | 23 | Select/Confirm |
| BACK | 4 | Back |

## Architecture

```
┌──────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  TV Remote        │────▶│  Android Key     │────▶│  JNI Detector   │
│  (D-pad input)    │     │  Events          │     │  (tv_detector)  │
└──────────────────┘     └──────────────────┘     └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  TvModeManager  │
                                                   │  (focus, state) │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Tauri Commands │
                                                   │  (tvm.rs)       │
                                                   └────────┬────────┘
                                                            │
                                                   ┌────────▼────────┐
                                                   │  Frontend       │
                                                   │  (useTvMode)    │
                                                   └─────────────────┘
```

## Usage

### From Rust (Tauri commands)

```rust
// Get TV mode state
let state = tv_mode_get_state(state)?;

// Handle D-pad input
tv_mode_handle_dpad_key(state, "down".into())?;

// Set focusable items count
tv_mode_set_total_items(state, 10)?;
```

### From Frontend (Vue composable)

```typescript
const {
  isTvMode,
  capabilities,
  handleDpadKey,
  setTotalItems,
  getState,
} = useTvMode();

// Check if running on TV
const state = await getState();
if (state?.isTvMode) {
  // Apply 10-foot UI styles
  document.documentElement.style.setProperty(
    '--ui-scale',
    state.uiScaleFactor.toString()
  );
}

// Handle D-pad navigation
await handleDpadKey('down');

// Set focusable items for a list
await setTotalItems(games.length);
```

## 10-Foot UI Guidelines

When TV mode is active:

1. **Scale factor**: 1.5x (150%) for text and UI elements
2. **Minimum focus target**: 48dp (vs 40dp for touch)
3. **Focus indicators**: Visible outline/glow on focused elements
4. **Simplified navigation**: Reduce nested menus, use horizontal rows
5. **Large text**: Minimum 18sp for body text, 24sp for headings

## CSS Integration

```css
/* Apply TV mode styles */
.tv-mode {
  font-size: 1.5rem;
}

.tv-mode :focus {
  outline: 3px solid #3b82f6;
  outline-offset: 2px;
}

.tv-mode .focusable {
  min-height: 48dp;
  min-width: 48dp;
}
```

## Testing

Test on:
- Android TV emulator (Android Studio)
- Physical device: Chromecast with Google TV, NVIDIA Shield, Xiaomi Mi Box
- Fire TV Stick
