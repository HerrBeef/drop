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

The `headwater://` URL scheme is registered automatically via the
**`tauri-plugin-deep-link`** plugin. The plugin config in `tauri.conf.json`:

```json
{
  "plugins": {
    "deep-link": {
      "mobile": [
        { "scheme": ["headwater"] }
      ],
      "desktop": {
        "schemes": ["headwater"]
      }
    }
  }
}
```

The plugin handles:
- **Android**: Adds the `<intent-filter>` with `android:scheme="headwater"` to the manifest during build
- **iOS**: Adds `CFBundleURLTypes` to Info.plist
- **Desktop**: Registers the protocol handler with the OS

### Manual Configuration (Alternative)

If you prefer manual control, you can add the intent filter directly to
`gen/android/app/src/main/AndroidManifest.xml` after running `tauri android init`:

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="headwater" />
</intent-filter>
```

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  External Source │────▶│  Android Intent  │────▶│  tauri-plugin-  │
│  (browser, app)  │     │  (headwater://)  │     │  deep-link      │
└─────────────────┘     └──────────────────┘     │  (auto manifest)│
                                                  └────────┬────────┘
                                                           │ deep-link://new-url event
                                                  ┌────────▼────────┐
                                                  │  lib.rs setup   │
                                                  │  (event listener)│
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
