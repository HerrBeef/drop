#!/usr/bin/env node
/**
 * Generate a monotonic versionCode for Android releases.
 *
 * Usage:
 *   node scripts/generate-version-code.mjs [baseVersionCode]
 *
 * Strategies (in order):
 *   1. If baseVersionCode is provided, use it + commit count since last tag
 *   2. If a previous android-v* tag exists, increment its versionCode
 *   3. Fall back to timestamp-based code (seconds since 2024-01-01)
 *
 * The versionCode must be a positive integer that increases with each release.
 * Android uses this for update comparison — it must never decrease.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(root, "..");

function git(args) {
  return execSync(`git ${args}`, { cwd: repoRoot, encoding: "utf-8" }).trim();
}

function getCurrentVersionCode() {
  try {
    const tauriPath = join(root, "src-tauri/tauri.conf.json");
    const tauri = JSON.parse(readFileSync(tauriPath, "utf-8"));
    return tauri.bundle?.android?.versionCode ?? null;
  } catch {
    return null;
  }
}

function getLatestAndroidTag() {
  try {
    return git("tag -l 'android-v*' --sort=-v:refname | head -1");
  } catch {
    return "";
  }
}

function getCommitCountSince(ref) {
  try {
    if (ref) {
      return parseInt(git(`rev-list --count ${ref}..HEAD`), 10);
    }
    return parseInt(git("rev-list --count HEAD"), 10);
  } catch {
    return 0;
  }
}

function generateFromTimestamp() {
  // Seconds since 2024-01-01 UTC — gives ~31M range for ~1 year
  // Good enough for monotonic versioning with room to grow
  const epoch = new Date("2024-01-01T00:00:00Z").getTime();
  const now = Date.now();
  return Math.floor((now - epoch) / 1000);
}

const baseVersionCode = process.argv[2]
  ? parseInt(process.argv[2], 10)
  : null;

let versionCode;
let strategy;

if (baseVersionCode && !isNaN(baseVersionCode)) {
  const latestTag = getLatestAndroidTag();
  const commits = getCommitCountSince(latestTag || null);
  versionCode = baseVersionCode + commits;
  strategy = `base (${baseVersionCode}) + commits since ${latestTag || "start"} (${commits})`;
} else {
  const current = getCurrentVersionCode();
  const latestTag = getLatestAndroidTag();

  if (current && latestTag) {
    const commits = getCommitCountSince(latestTag);
    versionCode = current + Math.max(1, commits);
    strategy = `current (${current}) + commits since ${latestTag} (${commits})`;
  } else if (current) {
    versionCode = current + 1;
    strategy = `current (${current}) + 1`;
  } else {
    versionCode = generateFromTimestamp();
    strategy = "timestamp-based (no previous version found)";
  }
}

console.log(JSON.stringify({ versionCode, strategy }, null, 2));
