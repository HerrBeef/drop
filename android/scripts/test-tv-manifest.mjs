#!/usr/bin/env node
/** Test the TV manifest injection script with a mock manifest. */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Mock manifest that resembles what Tauri generates
const MOCK_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <application
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/Theme.app">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

// Create mock gen directory
const mockDir = join(root, "src-tauri/gen/android/app/src/main");
mkdirSync(mockDir, { recursive: true });
const manifestPath = join(mockDir, "AndroidManifest.xml");
writeFileSync(manifestPath, MOCK_MANIFEST);
console.log("Created mock manifest");

// Run the injection script
console.log("\n--- First run ---");
try {
  execSync("node scripts/inject-tv-manifest.mjs", {
    cwd: root,
    stdio: "inherit",
  });
} catch (e) {
  console.error("Injection failed:", e.message);
  process.exit(1);
}

// Verify the result
const result = readFileSync(manifestPath, "utf-8");
console.log("\n--- Verification ---");

const checks = [
  { name: "leanback feature", pattern: 'android:name="android.software.leanback"' },
  { name: "touchscreen feature", pattern: 'android:name="android.hardware.touchscreen"' },
  { name: "banner attribute", pattern: 'android:banner="@drawable/tv_banner"' },
  { name: "LEANBACK_LAUNCHER", pattern: 'android.intent.category.LEANBACK_LAUNCHER' },
];

let passed = 0;
let failed = 0;
for (const check of checks) {
  if (result.includes(check.pattern)) {
    console.log(`  ✓ ${check.name}`);
    passed++;
  } else {
    console.log(`  ✗ ${check.name} — NOT FOUND`);
    failed++;
  }
}

// Test idempotency
console.log("\n--- Second run (idempotency) ---");
try {
  execSync("node scripts/inject-tv-manifest.mjs", {
    cwd: root,
    stdio: "inherit",
  });
} catch (e) {
  console.error("Second run failed:", e.message);
  process.exit(1);
}

const result2 = readFileSync(manifestPath, "utf-8");
// Count occurrences to ensure no duplicates
const leanbackCount = (result2.match(/LEANBACK_LAUNCHER/g) || []).length;
const bannerCount = (result2.match(/android:banner/g) || []).length;

if (leanbackCount === 1 && bannerCount === 1) {
  console.log("  ✓ Idempotent — no duplicates");
  passed++;
} else {
  console.log(`  ✗ Not idempotent — LEANBACK: ${leanbackCount}, banner: ${bannerCount}`);
  failed++;
}

// Cleanup
rmSync(join(root, "src-tauri/gen"), { recursive: true, force: true });
console.log("\nCleaned up mock files");

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
