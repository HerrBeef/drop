# Headwater Android Client

Android client for the Headwater game distribution platform, built with Tauri Mobile v2.

## Structure

```
android/
├── main/               # Nuxt 4 SPA frontend (mobile-first UI)
│   ├── pages/          # File-based routing (index, library, store, downloads, settings)
│   ├── components/     # Vue components (BottomNavigation, etc.)
│   └── composables/    # Shared composables
├── src-tauri/          # Rust backend with Tauri Mobile
│   ├── src/
│   │   ├── lib.rs      # Entry point, Tauri builder
│   │   ├── android/    # Android-specific JNI bridges
│   │   │   ├── device_info.rs      # Device info via android.os.Build
│   │   │   └── package_manager.rs  # PackageManager queries
│   │   ├── commands/   # Tauri command handlers
│   │   │   ├── settings.rs         # Server URL, auth token management
│   │   │   └── device.rs           # Device info, package queries
│   │   └── settings.rs # Settings store with validation
│   ├── tauri.conf.json # Tauri configuration
│   └── Cargo.toml      # Rust dependencies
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
cd src-tauri
cargo test
```

## Architecture

The Android client reuses the same Tauri v2 + Nuxt stack as the desktop client.
Android-specific functionality (device info, package management, APK installation)
is accessed through JNI bridges in the `src/android/` module.

See the [Android Support Epic](https://github.com/HerrBeef/drop/issues/137) for the full implementation plan.
