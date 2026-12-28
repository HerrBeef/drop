import { describe, it, expect } from "vitest";
import generateGameMeta from "./generateGameMeta";
import { DownloadableType } from "~/types";

describe("generateGameMeta", () => {
  it("creates metadata with the given gameId and version", () => {
    const meta = generateGameMeta("game-123", "1.0.0");
    expect(meta.id).toBe("game-123");
    expect(meta.version).toBe("1.0.0");
  });

  it("sets downloadType to Game", () => {
    const meta = generateGameMeta("game-123", "1.0.0");
    expect(meta.downloadType).toBe(DownloadableType.Game);
  });

  it("handles empty strings", () => {
    const meta = generateGameMeta("", "");
    expect(meta.id).toBe("");
    expect(meta.version).toBe("");
    expect(meta.downloadType).toBe(DownloadableType.Game);
  });

  it("handles semver-style versions", () => {
    const meta = generateGameMeta("my-game", "v2.0.0-beta.1+build.42");
    expect(meta.version).toBe("v2.0.0-beta.1+build.42");
  });
});
