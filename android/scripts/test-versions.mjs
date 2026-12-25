#!/usr/bin/env node
/**
 * Tests for version management scripts.
 * Run with: node scripts/test-versions.mjs
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (e) {
    console.error(`  ✗ ${name}: ${e.message}`);
    failed++;
  }
}

function runScript(script, args = []) {
  return execSync(`node ${join(root, "scripts", script)} ${args.join(" ")}`, {
    cwd: root,
    encoding: "utf-8",
  });
}

console.log("Testing version scripts...\n");

// Test: generate-version-code returns valid JSON
test("generate-version-code returns valid JSON", () => {
  const output = runScript("generate-version-code.mjs");
  const result = JSON.parse(output);
  assert(typeof result.versionCode === "number", "versionCode should be a number");
  assert(result.versionCode > 0, "versionCode should be positive");
  assert(typeof result.strategy === "string", "strategy should be a string");
});

// Test: generate-version-code with base
test("generate-version-code with explicit base", () => {
  const output = runScript("generate-version-code.mjs", ["5000"]);
  const result = JSON.parse(output);
  assert(result.versionCode >= 5000, "versionCode should be >= base");
});

// Test: sync-versions validates semver
test("sync-versions rejects invalid semver", () => {
  try {
    runScript("sync-versions.mjs", ["invalid"]);
    assert.fail("Should have thrown");
  } catch (e) {
    assert(e.message.includes("Invalid semver") || e.status === 1);
  }
});

// Test: sync-versions rejects missing version
test("sync-versions rejects missing version", () => {
  try {
    runScript("sync-versions.mjs", []);
    assert.fail("Should have thrown");
  } catch (e) {
    assert(e.status === 1);
  }
});

// Test: versionCode generation from semver
test("versionCode generation from semver formula", () => {
  // major * 1000000 + minor * 1000 + patch
  const cases = [
    ["0.1.0", 1000],
    ["1.0.0", 1000000],
    ["1.2.3", 1002003],
    ["0.2.0", 2000],
    ["10.20.30", 10020030],
  ];

  for (const [version, expected] of cases) {
    const parts = version.split(".").map(Number);
    const [major = 0, minor = 0, patch = 0] = parts;
    const code = major * 1000000 + minor * 1000 + patch;
    assert(code === expected, `${version} should be ${expected}, got ${code}`);
  }
});

// Test: tauri.conf.json has android bundle config
test("tauri.conf.json has android bundle config", () => {
  const tauri = JSON.parse(
    readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf-8"),
  );
  assert(tauri.bundle?.android, "Should have bundle.android config");
  assert(
    typeof tauri.bundle.android.versionCode === "number",
    "versionCode should be a number",
  );
  assert(
    typeof tauri.bundle.android.minSdkVersion === "number",
    "minSdkVersion should be a number",
  );
  assert(
    typeof tauri.bundle.android.targetSdkVersion === "number",
    "targetSdkVersion should be a number",
  );
});

// Test: package.json has version scripts
test("package.json has version scripts", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf-8"));
  assert(pkg.scripts?.["version:sync"], "Should have version:sync script");
  assert(pkg.scripts?.["version:code"], "Should have version:code script");
});

// Test: release workflow exists
test("android-release.yml workflow exists", () => {
  const workflowPath = join(root, "..", ".github/workflows/android-release.yml");
  const content = readFileSync(workflowPath, "utf-8");
  assert(content.includes("android-v*"), "Should trigger on android-v* tags");
  assert(content.includes("workflow_dispatch"), "Should support manual dispatch");
});

// Test: proguard rules exist
test("proguard-rules.pro exists", () => {
  const content = readFileSync(join(root, "proguard-rules.pro"), "utf-8");
  assert(content.includes("native"), "Should keep native methods");
  assert(content.includes("tauri"), "Should keep Tauri classes");
});

// Test: distribution docs exist
test("DISTRIBUTION.md exists", () => {
  const content = readFileSync(join(root, "docs/DISTRIBUTION.md"), "utf-8");
  assert(content.includes("versionCode"), "Should document versionCode");
  assert(content.includes("keystore"), "Should document signing");
  assert(content.includes("F-Droid"), "Should document F-Droid");
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
