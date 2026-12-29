import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const envKeys = [
  "LIBRARY",
  "DATA",
  "SESSION_SECRET",
  "METADATA_TIMEOUT",
  "LAUNCHBOX_INDEX_DIR",
  "EXTERNAL_URL",
  "OIDC_REQUIRE_HTTPS",
  "OIDC_PKCE",
  "CHECK_FOR_UPDATES",
  "NODE_ENV",
] as const;

type EnvKey = (typeof envKeys)[number];

describe("systemConfig", () => {
  let savedEnv: Partial<Record<EnvKey, string | undefined>> = {};
  let tempDirs: string[] = [];

  beforeEach(() => {
    vi.resetModules();
    savedEnv = {};
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      Reflect.deleteProperty(process.env, key);
    }
    vi.stubGlobal(
      "useRuntimeConfig",
      vi.fn(() => ({ headwaterVersion: "v1.2.3", gitRef: "abc123" })),
    );
  });

  afterEach(() => {
    for (const key of envKeys) {
      const value = savedEnv[key];
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
    tempDirs = [];
    vi.unstubAllGlobals();
  });

  async function loadConfig() {
    const { systemConfig } = await import("./sys-conf");
    return systemConfig;
  }

  function useTempData() {
    const dir = mkdtempSync(join(tmpdir(), "headwater-sys-conf-"));
    tempDirs.push(dir);
    process.env.DATA = dir;
    return dir;
  }

  it("reads paths, timeouts, URLs, and OIDC options from the environment", async () => {
    process.env.LIBRARY = "/srv/library";
    process.env.DATA = "/srv/data";
    process.env.SESSION_SECRET = "environment-secret";
    process.env.METADATA_TIMEOUT = "1234";
    process.env.LAUNCHBOX_INDEX_DIR = "/srv/launchbox";
    process.env.EXTERNAL_URL = "https://www.example.com/path";
    process.env.OIDC_REQUIRE_HTTPS = "false";
    process.env.OIDC_PKCE = "FALSE";
    process.env.CHECK_FOR_UPDATES = "true";

    const config = await loadConfig();

    expect(config.getLibraryFolder()).toBe("/srv/library");
    expect(config.getDataFolder()).toBe("/srv/data");
    expect(config.getSessionSecret()).toBe("environment-secret");
    expect(config.getMetadataTimeout()).toBe(1234);
    expect(config.getLaunchboxIndexDir()).toBe("/srv/launchbox");
    expect(config.getExternalUrl()).toBe("https://www.example.com/path");
    expect(config.shouldOidcRequireHttps()).toBe(false);
    expect(config.shouldOidcUsePkce()).toBe(false);
    expect(config.shouldCheckForUpdates()).toBe(true);
  });

  it("uses secure defaults and runtime build metadata", async () => {
    process.env.SESSION_SECRET = "environment-secret";

    const config = await loadConfig();

    expect(config.getLibraryFolder()).toBe("./.data/library");
    expect(config.getDataFolder()).toBe("./.data/data");
    expect(config.getMetadataTimeout()).toBe(5000);
    expect(config.getLaunchboxIndexDir()).toBeUndefined();
    expect(config.getExternalUrl()).toBe("http://localhost:3000");
    expect(config.getHeadwaterVersion()).toBe("v1.2.3");
    expect(config.getGitRef()).toBe("abc123");
    expect(config.shouldOidcRequireHttps()).toBe(true);
    expect(config.shouldOidcUsePkce()).toBe(true);
    expect(config.shouldCheckForUpdates()).toBe(false);
  });

  it("enables update checks by default in production", async () => {
    process.env.SESSION_SECRET = "environment-secret";
    process.env.NODE_ENV = "production";

    const config = await loadConfig();

    expect(config.shouldCheckForUpdates()).toBe(true);
  });

  it("allows update checks to be disabled in production", async () => {
    process.env.SESSION_SECRET = "environment-secret";
    process.env.NODE_ENV = "production";
    process.env.CHECK_FOR_UPDATES = "false";

    const config = await loadConfig();

    expect(config.shouldCheckForUpdates()).toBe(false);
  });

  it("generates a private session secret and reuses it after reload", async () => {
    const dataDir = useTempData();
    const secretPath = join(dataDir, ".session-secret");

    const first = await loadConfig();
    const secret = first.getSessionSecret();

    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(readFileSync(secretPath, "utf8")).toBe(secret);
    expect(statSync(secretPath).mode & 0o777).toBe(0o600);

    vi.resetModules();
    const second = await loadConfig();
    expect(second.getSessionSecret()).toBe(secret);
  });

  it("trims a session secret loaded from disk", async () => {
    const dataDir = useTempData();
    writeFileSync(join(dataDir, ".session-secret"), "  file-secret\n");

    const config = await loadConfig();

    expect(config.getSessionSecret()).toBe("file-secret");
  });
});
