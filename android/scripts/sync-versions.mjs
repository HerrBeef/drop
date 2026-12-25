#!/usr/bin/env node
/**
 * Sync version across Android project files.
 *
 * Usage:
 *   node scripts/sync-versions.mjs <version> [versionCode]
 *
 * Examples:
 *   node scripts/sync-versions.mjs 0.2.0        # Auto-generates versionCode
 *   node scripts/sync-versions.mjs 0.2.0 42     # Explicit versionCode
 *
 * Syncs version to:
 *   - android/src-tauri/Cargo.toml
 *   - android/src-tauri/tauri.conf.json
 *   - android/package.json
 *   - android/main/package.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const version = process.argv[2];
const explicitVersionCode = process.argv[3];

if (!version) {
  console.error("Usage: node scripts/sync-versions.mjs <version> [versionCode]");
  process.exit(1);
}

// Validate semver format
const semverRegex = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
if (!semverRegex.test(version)) {
  console.error(`Invalid semver version: ${version}`);
  process.exit(1);
}

// Generate versionCode from semver if not provided
// Format: major * 1000000 + minor * 1000 + patch
function generateVersionCode(v) {
  const parts = v.split("-")[0].split(".").map(Number);
  const [major = 0, minor = 0, patch = 0] = parts;
  return major * 1000000 + minor * 1000 + patch;
}

const versionCode = explicitVersionCode
  ? parseInt(explicitVersionCode, 10)
  : generateVersionCode(version);

if (isNaN(versionCode) || versionCode <= 0) {
  console.error(`Invalid versionCode: ${explicitVersionCode}`);
  process.exit(1);
}

console.log(`Syncing version ${version} (code: ${versionCode})...`);

// 1. Update Cargo.toml
const cargoPath = join(root, "src-tauri/Cargo.toml");
let cargo = readFileSync(cargoPath, "utf-8");
cargo = cargo.replace(/^version = ".*"$/m, `version = "${version}"`);
writeFileSync(cargoPath, cargo);
console.log(`  ✓ ${cargoPath}`);

// 2. Update tauri.conf.json
const tauriPath = join(root, "src-tauri/tauri.conf.json");
const tauri = JSON.parse(readFileSync(tauriPath, "utf-8"));
tauri.version = version;
// Store versionCode in bundle android config for Gradle to pick up
if (!tauri.bundle) tauri.bundle = {};
if (!tauri.bundle.android) tauri.bundle.android = {};
tauri.bundle.android.versionCode = versionCode;
writeFileSync(tauriPath, JSON.stringify(tauri, null, 2) + "\n");
console.log(`  ✓ ${tauriPath}`);

// 3. Update android/package.json
const androidPkgPath = join(root, "package.json");
const androidPkg = JSON.parse(readFileSync(androidPkgPath, "utf-8"));
androidPkg.version = version;
writeFileSync(androidPkgPath, JSON.stringify(androidPkg, null, 2) + "\n");
console.log(`  ✓ ${androidPkgPath}`);

// 4. Update android/main/package.json
const mainPkgPath = join(root, "main/package.json");
const mainPkg = JSON.parse(readFileSync(mainPkgPath, "utf-8"));
mainPkg.version = version;
writeFileSync(mainPkgPath, JSON.stringify(mainPkg, null, 2) + "\n");
console.log(`  ✓ ${mainPkgPath}`);

console.log(`\nDone! Version ${version} (code: ${versionCode}) synced.`);
console.log("\nNext steps:");
console.log("  1. Review the changes: git diff");
console.log("  2. Commit: git add -A && git commit -m 'chore: bump version to " + version + "'");
console.log("  3. Tag: git tag android-v" + version);
