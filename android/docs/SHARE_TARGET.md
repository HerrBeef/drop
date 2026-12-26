# Share Target Setup

## Overview

The Headwater Android client can receive APK/XAPK/APKM files shared from other apps
(file managers, browsers, etc.) via Android's share sheet.

## Supported MIME Types

| MIME Type | File Types |
|-----------|-----------|
| `application/vnd.android.package-archive` | `.apk` |
| `application/zip` | `.xapk`, `.apkm`, `.apks` |
| `application/octet-stream` | Any (detected by extension) |

## Android Manifest Configuration

To register as a share target, add the following intent filter to the main activity
in `AndroidManifest.xml`:

```xml
<intent-filter>
    <action android:name="android.intent.action.SEND" />
    <category android:name="android.intent.category.DEFAULT" />
    <data android:mimeType="application/vnd.android.package-archive" />
    <data android:mimeType="application/zip" />
    <data android:mimeType="application/octet-stream" />
</intent-filter>
```

### How to Add

Since Tauri v2 generates the AndroidManifest during build, you have two options:

#### Option A: Post-build manifest edit (Recommended for now)

1. Build the Android project once:
   ```bash
   cd android && pnpm tauri android init
   ```

2. Edit `gen/android/app/src/main/AndroidManifest.xml` to add the intent filter above

3. Remove the manifest from `.gitignore` so it's committed:
   ```bash
   # In android/.gitignore, change:
   /gen/
   # To:
   /gen/**
   !/gen/android/app/src/main/AndroidManifest.xml
   ```

#### Option B: Custom Tauri plugin (Future)

A custom Tauri plugin could be created to inject the share target intent filter
automatically during build, similar to how `tauri-plugin-deep-link` handles
VIEW intents.

## Architecture

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  External App    │────▶│  Android Share   │────▶│  JNI Bridge     │
│  (file manager)  │     │  Sheet (SEND)    │     │  (share_intent_ │
└─────────────────┘     └──────────────────┘     │   handler.rs)   │
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  ShareTarget    │
                                                  │  Manager        │
                                                  │  (queue, status)│
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  Tauri Commands │
                                                  │  (sharetarget.rs)│
                                                  └────────┬────────┘
                                                           │
                                                  ┌────────▼────────┐
                                                  │  Frontend       │
                                                  │  (useShareTarget)│
                                                  └─────────────────┘
```

## Usage

### From Rust (Tauri commands)

```rust
// List pending shares
let pending = share_target_list_pending(state)?;

// Confirm a share
let apk = share_target_confirm(state, id)?;

// Dismiss a share
share_target_dismiss(state, id)?;
```

### From Frontend (Vue composable)

```typescript
const {  
  pendingShares,
  pendingCount,
  confirmShare,
  dismissShare,
  checkLaunchIntent,
} = useShareTarget();

// Check for share intent on app launch
const sharedApk = await checkLaunchIntent();

// Confirm a shared APK
await confirmShare(sharedApk.id);

// Dismiss a shared APK
await dismissShare(sharedApk.id);
```

### From Another App (Android)

```kotlin
val intent = Intent(Intent.ACTION_SEND).apply {
    type = "application/vnd.android.package-archive"
    putExtra(Intent.EXTRA_STREAM, apkUri)
}
startActivity(Intent.createChooser(intent, "Share APK with Headwater"))
```

## Share Lifecycle

```
┌──────────┐    parse     ┌───────┐    confirm    ┌───────────┐
│ Pending   │────────────▶│ Ready  │─────────────▶│ Confirmed │
└──────────┘              └───────┘               └───────────┘
     │                      │
     │      dismiss         │      dismiss
     └──────────┬───────────┘
                ▼
          ┌───────────┐
          │ Dismissed  │
          └───────────┘
```

## Security Considerations

- Only supported MIME types are accepted
- Files are copied to app-private cache before processing
- Shared files are not automatically installed — user confirmation required
- Maximum 10 pending shares to prevent memory exhaustion
- Terminal shares (confirmed/dismissed/error) can be cleared automatically
