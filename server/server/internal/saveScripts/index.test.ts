import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import saveScriptsManager from "./index";

const mocks = vi.hoisted(() => {
  const listCache = { get: vi.fn(), set: vi.fn(), clear: vi.fn() };
  const contentCache = { get: vi.fn(), set: vi.fn(), clear: vi.fn() };
  return {
    listCache,
    contentCache,
    createCache: vi.fn((name: string) =>
      name === "saveScripts:list" ? listCache : contentCache,
    ),
    fetch: vi.fn(),
    warn: vi.fn(),
  };
});

vi.mock("../cache", () => ({
  default: { createCache: mocks.createCache },
}));

vi.mock("../logging", () => ({
  logger: { warn: mocks.warn },
}));

const cacheNames = mocks.createCache.mock.calls.map((call) => call[0]);

const rhaiEntry = {
  name: "game.rhai",
  path: "scripts/game.rhai",
  download_url: "https://example.test/game.rhai",
  html_url: "https://example.test/view/game.rhai",
  type: "file",
};

const manifestEntry = {
  name: "game.yml",
  path: "manifests/game.yml",
  download_url: null,
  html_url: "https://example.test/view/game.yml",
  type: "file",
};

describe("save scripts manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("$fetch", mocks.fetch);
    mocks.listCache.get.mockResolvedValue(null);
    mocks.contentCache.get.mockResolvedValue(null);
    mocks.listCache.set.mockResolvedValue(undefined);
    mocks.contentCache.set.mockResolvedValue(undefined);
    mocks.listCache.clear.mockResolvedValue(undefined);
    mocks.contentCache.clear.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates dedicated list and content caches", () => {
    expect(cacheNames).toEqual(["saveScripts:list", "saveScripts:content"]);
  });

  it("lists and filters Rhai scripts and Ludusavi manifests", async () => {
    mocks.fetch.mockImplementation(async (url: string) => {
      if (url.endsWith("/scripts")) {
        return [
          rhaiEntry,
          { ...rhaiEntry, name: "ignored.txt" },
          { ...rhaiEntry, type: "dir" },
        ];
      }
      return [manifestEntry];
    });

    await expect(saveScriptsManager.listScripts()).resolves.toEqual([
      {
        name: "game.rhai",
        slug: "game",
        type: "rhai",
        downloadUrl: "https://example.test/game.rhai",
        htmlUrl: "https://example.test/view/game.rhai",
      },
      {
        name: "game.yml",
        slug: "game",
        type: "ludusavi",
        downloadUrl:
          "https://raw.githubusercontent.com/HerrBeef/headwater-save-scripts/main/manifests/game.yml",
        htmlUrl: "https://example.test/view/game.yml",
      },
    ]);
    expect(mocks.listCache.set).toHaveBeenCalledWith("all", expect.any(Array), {
      ttl: 3600,
    });
  });

  it("returns cached script lists without fetching", async () => {
    const cached = [{ name: "cached.rhai" }];
    mocks.listCache.get.mockResolvedValue(cached);

    await expect(saveScriptsManager.listScripts()).resolves.toBe(cached);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("logs directory failures and returns an empty list", async () => {
    const error = new Error("network failed");
    mocks.fetch.mockRejectedValue(error);

    await expect(saveScriptsManager.listScripts()).resolves.toEqual([]);
    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, dir: "scripts" },
      "Failed to fetch from community repo",
    );
    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, dir: "manifests" },
      "Failed to fetch from community repo",
    );
  });

  it("gets Rhai content before trying manifests", async () => {
    mocks.fetch.mockResolvedValue("script content");

    await expect(saveScriptsManager.getScript("game")).resolves.toEqual({
      name: "game.rhai",
      slug: "game",
      type: "rhai",
      content: "script content",
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.fetch.mock.calls[0][0]).toContain("/scripts/game.rhai");
    expect(mocks.contentCache.set).toHaveBeenCalledWith(
      "game",
      expect.objectContaining({ type: "rhai" }),
      { ttl: 3600 },
    );
  });

  it("falls back to Ludusavi content", async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error("missing"))
      .mockResolvedValueOnce("manifest");

    await expect(saveScriptsManager.getScript("game")).resolves.toEqual({
      name: "game.yml",
      slug: "game",
      type: "ludusavi",
      content: "manifest",
    });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("returns null when neither script type exists", async () => {
    mocks.fetch.mockRejectedValue(new Error("missing"));

    await expect(saveScriptsManager.getScript("missing")).resolves.toBeNull();
    expect(mocks.contentCache.set).not.toHaveBeenCalled();
  });

  it("returns cached script content", async () => {
    const cached = {
      name: "game.rhai",
      slug: "game",
      type: "rhai",
      content: "cached",
    };
    mocks.contentCache.get.mockResolvedValue(cached);

    await expect(saveScriptsManager.getScript("game")).resolves.toBe(cached);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("gets and caches a specific Ludusavi manifest", async () => {
    mocks.fetch.mockResolvedValue("manifest");

    await expect(
      saveScriptsManager.getLudusaviManifest("game"),
    ).resolves.toEqual({
      name: "game.yml",
      slug: "game",
      type: "ludusavi",
      content: "manifest",
    });
    expect(mocks.contentCache.get).toHaveBeenCalledWith("ludusavi:game");
    expect(mocks.contentCache.set).toHaveBeenCalledWith(
      "ludusavi:game",
      expect.any(Object),
      { ttl: 3600 },
    );
  });

  it("lists and caches only Ludusavi manifests", async () => {
    mocks.fetch.mockResolvedValue([manifestEntry]);

    const result = await saveScriptsManager.listLudusaviManifests();

    expect(result).toHaveLength(1);
    expect(result[0].type).toBe("ludusavi");
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.listCache.set).toHaveBeenCalledWith("ludusavi:all", result, {
      ttl: 3600,
    });
  });

  it("clears both caches", async () => {
    await saveScriptsManager.clearCache();

    expect(mocks.listCache.clear).toHaveBeenCalledTimes(1);
    expect(mocks.contentCache.clear).toHaveBeenCalledTimes(1);
  });
});
