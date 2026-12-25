# Android Distribution Guide

This document covers how to build, sign, and distribute the Headwater Android client.

## Prerequisites

- Android SDK (API 34+) with NDK
- Rust nightly toolchain with Android targets:
  ```bash
  rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
  ```
- Java 17+ (OpenJDK)
- pnpm

## Version Management

Versions are synced across all project files using the sync script:

```bash
cd android

# Sync version (auto-generates versionCode from semver)
node scripts/sync-versions.mjs 0.2.0

# Sync version with explicit versionCode
node scripts/sync-versions.mjs 0.2.0 42

# Generate next versionCode based on git history
node scripts/generate-version-code.mjs
```

The versionCode must be a **monotonically increasing integer** — Android uses it
for update comparison. The sync script generates it from semver:
`major * 1000000 + minor * 1000 + patch`.

## Building Locally

```bash
cd android/src-tauri

# Debug build (for testing)
cargo tauri android build --debug --apk

# Release build (requires signing config)
cargo tauri android build --release --aab --apk

# Split APKs per ABI (smaller downloads)
cargo tauri android build --release --apk --split-per-abi
```

## Signing Configuration

### Generating a Keystore

```bash
keytool -genkey -v \
  -keystore release.keystore \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -alias headwater
```

**Important:** Back up your keystore file and remember the passwords. If you lose
the keystore, you cannot publish updates to the same app — users would need to
uninstall and reinstall.

### Local Signing

Set these environment variables before building:

```bash
export KEYSTORE_PATH=/path/to/release.keystore
export KEYSTORE_PASSWORD=your_keystore_password
export KEY_ALIAS=headwater
export KEY_PASSWORD=your_key_password

cargo tauri android build --release --aab --apk
```

### CI Signing (GitHub Actions)

Add these secrets to your GitHub repository:

| Secret | Description |
|--------|-------------|
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded keystore file |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias |
| `ANDROID_KEY_PASSWORD` | Key password |

To encode your keystore:
```bash
base64 -w 0 release.keystore
```

## Release Process

### 1. Bump Version

```bash
cd android
node scripts/sync-versions.mjs 0.2.0
```

### 2. Commit and Tag

```bash
git add -A
git commit -m "chore: bump Android version to 0.2.0"
git tag android-v0.2.0
git push origin develop android-v0.2.0
```

### 3. CI Builds and Releases

The `android-release.yml` workflow triggers on `android-v*` tags and:
1. Builds release APK + AAB
2. Signs with the configured keystore
3. Creates a GitHub Release with the artifacts attached
4. Marks pre-releases for tags containing `beta`, `alpha`, or `rc`

## Distribution Channels

### GitHub Releases (Primary)

Users download the APK directly from the GitHub Releases page. This is the
simplest distribution method and works immediately.

**Sideloading instructions for users:**
1. Download the APK from GitHub Releases
2. Open the downloaded file
3. Android will prompt to allow installation from unknown sources
4. Enable the permission and confirm installation

### F-Droid (Planned)

F-Droid requires:
- All dependencies must be F-Droid compatible (no proprietary SDKs)
- Build must be reproducible from source
- Submission via merge request to [fdroiddata](https://gitlab.com/fdroid/fdroiddata)

### Obtainium (Planned)

Obtainium supports adding apps from GitHub Releases. Users can add Headwater
by pointing Obtainium at the repository URL. An Obtainium config JSON will be
provided in releases.

## Build Optimization

### ProGuard/R8

Release builds use R8 for code shrinking and obfuscation. Rules are in
`android/proguard-rules.pro`. Key rules:
- Keep native methods (JNI bridges)
- Keep Tauri classes
- Keep Serializable/Parcelable implementations
- Strip debug logging

### ABI Splits

Use `--split-per-abi` to generate separate APKs per architecture:
- `arm64-v8a` — Modern 64-bit ARM (most phones)
- `armeabi-v7a` — Older 32-bit ARM
- `x86_64` — Emulators and some tablets

This reduces download size significantly. A universal APK is also generated
as fallback.

## Troubleshooting

### "Failed to find Android SDK"
Set `ANDROID_HOME` and `NDK_HOME` environment variables.

### "Keystore not found"
Ensure `KEYSTORE_PATH` points to a valid keystore file.

### "versionCode must increase"
The versionCode in `tauri.conf.json` must be higher than any previously
released version. Use `generate-version-code.mjs` to compute the next value.
