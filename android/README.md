# Headwater Android Client

Android client for the Headwater game distribution platform, built with Tauri Mobile v2.

## Structure

```
android/
├── main/               # Nuxt 4 SPA frontend (mobile-first UI)
│   ├── pages/          # File-based routing (index, library, apps, store, downloads, settings)
│   ├── components/     # Vue components (BottomNavigation, etc.)
│   └── composables/    # Shared composables
├── src-tauri/          # Rust backend with Tauri Mobile
│   ├── src/
│   │   ├── lib.rs      # Entry point, Tauri builder
│   │   ├── android/    # Android-specific JNI bridges
│   │   │   ├── device_info.rs      # Device info via android.os.Build
│   │   │   ├── package_manager.rs  # PackageManager queries
│   │   │   ├── apk_parser.rs       # APK metadata parsing
│   │   │   ├── package_installer.rs # APK installation via PackageInstaller
│   │   │   └── intent_launcher.rs  # App launching via intents
│   │   ├── commands/   # Tauri command handlers
│   │   │   ├── settings.rs         # Server URL, auth token management
│   │   │   ├── device.rs           # Device info, package queries
│   │   │   ├── downloads.rs        # Download queue management
│   │   │   ├── library.rs          # Game library, launch, playtime
│   │   │   ├── system.rs           # Cloud saves, lifecycle, notifications
│   │   │   ├── updates.rs          # Update checking and management
│   │   │   ├── compat.rs           # Device compatibility reports
│   │   │   └── offline.rs          # Downloaded APK store
│   │   ├── app_category.rs         # App categorization
│   │   ├── cloud_save_manager.rs   # Cloud save sync
│   │   ├── device_compat.rs        # Device compatibility
│   │   ├── download_manager.rs     # Download queue
│   │   ├── downloaded_apk_store.rs # Offline APK storage
│   │   ├── game_library.rs         # Installed games/apps
│   │   ├── lifecycle_handler.rs    # App lifecycle events
│   │   ├── notification_manager.rs # Notifications
│   │   ├── playtime_tracker.rs     # Playtime sessions
│   │   ├── update_manager.rs       # Update management
│   │   └── settings.rs             # Settings store
│   ├── tauri.conf.json # Tauri configuration
│   └── Cargo.toml      # Rust dependencies
├── scripts/            # Build and version scripts
│   ├── sync-versions.mjs       # Sync version across files
│   ├── generate-version-code.mjs # Generate monotonic versionCode
│   └── test-versions.mjs       # Test version scripts
├── docs/
│   └── DISTRIBUTION.md # Build, sign, and distribute guide
├── proguard-rules.pro  # R8/ProGuard rules for release
└── package.json        # Root package (Tauri CLI)
```

## Development

```bash
# Install dependencies
pnpm install

# Run in development mode (requires Android emulator or device)
pnpm tauri android dev

# Build release APK
pnpm tauri android build
```

## Testing

```bash
# Rust tests
cd src-tauri && cargo test

# Version script tests
node scripts/test-versions.mjs
```

## Version Management

```bash
# Sync version across all files
node scripts/sync-versions.mjs 0.2.0

# Generate next versionCode
node scripts/generate-version-code.mjs
```

See [docs/DISTRIBUTION.md](docs/DISTRIBUTION.md) for the full release process.

## Architecture

The Android client reuses the same Tauri v2 + Nuxt stack as the desktop client.
Android-specific functionality (device info, package management, APK installation)
is accessed through JNI bridges in the `src/android/` module.

See the [Android Support Epic](https://github.com/HerrBeef/headwater/issues/137) for the full implementation plan.
