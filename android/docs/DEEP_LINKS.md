# Deep Linking Setup

## Overview

The Headwater Android client supports deep links via the `headwater://` URL scheme.
This allows opening specific content directly from web pages, other apps, or QR codes.

## Supported Deep Link Formats

| URL | Action |
|-----|--------|
| `headwater://game/<id>` | Open game detail page |
| `headwater://game/<id>/install` | Open game detail and trigger install |
| `headwater://app/<id>` | Open app detail page |
| `headwater://app/<id>/install` | Open app detail and trigger install |
| `headwater://settings` | Open settings page |
| `headwater://downloads` | Open downloads page |
| `headwater://library` | Open library page |
| `headwater://server/<alias>/game/<id>` | Open game on specific server |
| `headwater://server/<alias>/app/<id>` | Open app on specific server |

## Android Manifest Configuration

To register the `headwater://` URL scheme on Android, add the following intent filter
to the main activity in `AndroidManifest.xml`:

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="headwater" />
</intent-filter>
```

### Option A: Custom AndroidManifest (Recommended)

Tauri v2 generates the AndroidManifest during build. To customize it:

1. Build once to generate the `gen/android` directory:
   ```bash
   pnpm tauri android init
   ```

2. Edit `gen/android/app/src/main/AndroidManifest.xml` to add the intent filter

3. Remove `gen/android/app/src/main/AndroidManifest.xml` from `.gitignore` so it's committed

### Option B: tauri-plugin-deep-link

Alternatively, use the official Tauri deep link plugin:

```toml
# Cargo.toml
[dependencies]
tauri-plugin-deep-link = "2"
```

```json
// tauri.conf.json
{
  "plugins": {
    "deep-link": {
      "desktop": { "schemes": ["headwater"] },
      "mobile": { "schemes": ["headwater"] }
    }
  }
}
```

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  External Source │────▶│  Android Intent  │────▶│  JNI Bridge     │
│  (browser, app)  │     │  (headwater://)  │     │  (deep_link_    │
└─────────────────┘     └──────────────────┘     │   handler.rs)   │
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  DeepLinkManager │
                                                  │  (parse, queue)  │
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  Tauri Commands │
                                                  │  (deeplink.rs)  │
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  Frontend       │
                                                  │  (useDeepLink)  │
                                                  └─────────────────┘
```

## Usage

### From Rust (Tauri commands)

```rust
// Parse a URL
let link = deep_link_parse("headwater://game/123".into());

// Register and queue a deep link
deep_link_register(state, "headwater://game/123".into())?;

// Get the frontend route
let route = deep_link_route("headwater://settings".into()); // "/settings"
```

### From Frontend (Vue composable)

```typescript
const { handleDeepLink, checkLaunchIntent } = useDeepLink();

// Handle a deep link URL
await handleDeepLink("headwater://game/123");

// Check if app was launched via deep link (call on mount)
await checkLaunchIntent();
```

### From Web Page

```html
<a href="headwater://game/abc123">Open in Headwater</a>
<a href="headwater://game/abc123/install">Install via Headwater</a>
```

## Testing

```bash
# Rust tests
cd android/src-tauri && cargo test deep_link

# All tests
cd android/src-tauri && cargo test
```

## Security Considerations

- Only `headwater://` scheme URLs are accepted; all others are rejected as `Unknown`
- Unknown deep links are not added to the pending queue
- The pending queue is capped at 20 entries to prevent memory exhaustion
- Deep links cannot execute arbitrary code — they only trigger navigation
