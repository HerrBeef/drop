#!/usr/bin/env node
/**
 * Inject Android TV manifest entries into the Tauri-generated AndroidManifest.xml.
 *
 * This script runs after `tauri android init` (or before `tauri android build`)
 * to add TV-specific configuration that Tauri doesn't generate by default:
 *
 * - <uses-feature> declarations for leanback and touchscreen
 * - android:banner attribute on <application>
 * - LEANBACK_LAUNCHER category on the main activity
 * - Copies the TV banner drawable into the project
 *
 * Usage:
 *   node scripts/inject-tv-manifest.mjs
 *
 * The script is idempotent — running it multiple times is safe.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Possible manifest locations (depends on Tauri version and init state)
const MANIFEST_PATHS = [
  join(root, "src-tauri/gen/android/app/src/main/AndroidManifest.xml"),
  join(root, "gen/android/app/src/main/AndroidManifest.xml"),
];

// TV banner source and destination
const BANNER_SOURCE = join(root, "tv/tv_banner.png");
const BANNER_DEST_DIRS = [
  join(root, "src-tauri/gen/android/app/src/main/res/drawable-xhdpi"),
  join(root, "gen/android/app/src/main/res/drawable-xhdpi"),
];

function findManifest() {
  for (const path of MANIFEST_PATHS) {
    if (existsSync(path)) {
      return path;
    }
  }
  return null;
}

function injectUsesFeatures(manifest) {
  const features = [
    '    <uses-feature android:name="android.software.leanback" android:required="false" />',
    '    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />',
  ];

  let result = manifest;
  let added = 0;

  for (const feature of features) {
    const featureName = feature.match(/android:name="([^"]+)"/)?.[1];
    if (featureName && result.includes(`android:name="${featureName}"`)) {
      console.log(`  ⊘ uses-feature ${featureName} already present`);
      continue;
    }

    // Insert after the last <uses-feature> or after <uses-permission> block, or before <application>
    if (result.includes("<uses-feature")) {
      // Find the last uses-feature and insert after it
      const lastFeatureIndex = result.lastIndexOf("<uses-feature");
      const endOfLine = result.indexOf("/>", lastFeatureIndex);
      if (endOfLine !== -1) {
        result =
          result.slice(0, endOfLine + 2) +
          "\n" + feature +
          result.slice(endOfLine + 2);
        added++;
        console.log(`  ✓ Added uses-feature ${featureName}`);
        continue;
      }
    }

    // Fallback: insert before <application>
    const appIndex = result.indexOf("<application");
    if (appIndex !== -1) {
      result =
        result.slice(0, appIndex) +
        feature + "\n\n    " +
        result.slice(appIndex);
      added++;
      console.log(`  ✓ Added uses-feature ${featureName}`);
    }
  }

  return { result, added };
}

function injectBanner(manifest) {
  if (manifest.includes("android:banner")) {
    console.log("  ⊘ android:banner already present");
    return { result: manifest, added: 0 };
  }

  // Add android:banner to the <application> tag
  const appMatch = manifest.match(/<application([^>]*)>/);
  if (!appMatch) {
    console.error("  ✗ Could not find <application> tag");
    return { result: manifest, added: 0 };
  }

  const appTag = appMatch[0];
  const newAppTag = appTag.replace(
    "<application",
    '<application\n        android:banner="@drawable/tv_banner"',
  );

  const result = manifest.replace(appTag, newAppTag);
  console.log("  ✓ Added android:banner to <application>");
  return { result, added: 1 };
}

function injectLeanbackLauncher(manifest) {
  if (manifest.includes("LEANBACK_LAUNCHER")) {
    console.log("  ⊘ LEANBACK_LAUNCHER already present");
    return { result: manifest, added: 0 };
  }

  // Find the main activity's intent-filter with LAUNCHER category
  // and add LEANBACK_LAUNCHER after it
  const launcherCategory = '<category android:name="android.intent.category.LAUNCHER" />';
  const leanbackCategory = '\n            <category android:name="android.intent.category.LEANBACK_LAUNCHER" />';

  if (!manifest.includes(launcherCategory)) {
    // Try without self-closing tag
    const launcherAlt = '<category android:name="android.intent.category.LAUNCHER">';
    if (manifest.includes(launcherAlt)) {
      const result = manifest.replace(
        launcherAlt,
        launcherAlt + leanbackCategory,
      );
      console.log("  ✓ Added LEANBACK_LAUNCHER category");
      return { result, added: 1 };
    }
    console.error("  ✗ Could not find LAUNCHER category in manifest");
    return { result: manifest, added: 0 };
  }

  const result = manifest.replace(
    launcherCategory,
    launcherCategory + leanbackCategory,
  );
  console.log("  ✓ Added LEANBACK_LAUNCHER category");
  return { result, added: 1 };
}

function copyBanner() {
  if (!existsSync(BANNER_SOURCE)) {
    console.log(`  ⊘ Banner source not found: ${BANNER_SOURCE}`);
    console.log("    Create android/tv/tv_banner.png (320x180) to enable TV banner");
    return false;
  }

  for (const destDir of BANNER_DEST_DIRS) {
    const destPath = join(destDir, "tv_banner.png");
    // Check if the parent gen directory exists
    const genDir = destDir.split("/gen/")[0] + "/gen";
    if (!existsSync(genDir)) {
      continue;
    }

    mkdirSync(destDir, { recursive: true });
    copyFileSync(BANNER_SOURCE, destPath);
    console.log(`  ✓ Copied banner to ${destPath}`);
    return true;
  }

  console.log("  ⊘ No gen/android directory found for banner copy");
  return false;
}

function main() {
  console.log("Injecting Android TV manifest entries...\n");

  const manifestPath = findManifest();
  if (!manifestPath) {
    console.error("✗ AndroidManifest.xml not found.");
    console.error("  Run 'cargo tauri android init' first, or ensure the project is built.");
    console.error("  Searched paths:");
    for (const p of MANIFEST_PATHS) {
      console.error(`    - ${p}`);
    }
    process.exit(1);
  }

  console.log(`  Manifest: ${manifestPath}\n`);

  let manifest = readFileSync(manifestPath, "utf-8");
  let totalAdded = 0;

  // 1. Inject <uses-feature> declarations
  console.log("Uses features:");
  const features = injectUsesFeatures(manifest);
  manifest = features.result;
  totalAdded += features.added;

  // 2. Inject android:banner
  console.log("\nBanner:");
  const banner = injectBanner(manifest);
  manifest = banner.result;
  totalAdded += banner.added;

  // 3. Inject LEANBACK_LAUNCHER category
  console.log("\nLauncher:");
  const launcher = injectLeanbackLauncher(manifest);
  manifest = launcher.result;
  totalAdded += launcher.added;

  // 4. Copy banner drawable
  console.log("\nDrawable:");
  copyBanner();

  // Write the modified manifest
  if (totalAdded > 0) {
    writeFileSync(manifestPath, manifest);
    console.log(`\n✓ Manifest updated (${totalAdded} additions)`);
  } else {
    console.log("\n✓ Manifest already up to date");
  }
}

main();
