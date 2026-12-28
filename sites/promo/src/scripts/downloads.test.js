import { describe, it, expect } from "vitest";
import { platforms, allFiles, filterReleases } from "./downloads.js";

describe("platforms", () => {
  it("defines Windows, Linux, and macOS platforms", () => {
    expect(Object.keys(platforms)).toEqual(["Windows", "Linux", "macOS"]);
  });

  it("each platform has a name, description, icon, and files", () => {
    for (const [key, platform] of Object.entries(platforms)) {
      expect(platform.name, `${key} name`).toBeTruthy();
      expect(platform.description, `${key} description`).toBeTruthy();
      expect(platform.icon, `${key} icon`).toBeTruthy();
      expect(platform.files, `${key} files`).toBeTruthy();
      expect(Object.keys(platform.files).length, `${key} files count`).toBeGreaterThan(0);
    }
  });

  it("Windows only has x64", () => {
    expect(Object.keys(platforms.Windows.files)).toEqual(["x64"]);
    expect(platforms.Windows.files.x64).toBe("_x64-setup.exe");
  });

  it("Linux has x64 and ARM64", () => {
    expect(Object.keys(platforms.Linux.files)).toEqual(["x64", "ARM64"]);
    expect(platforms.Linux.files.x64).toBe("_amd64.deb");
    expect(platforms.Linux.files.ARM64).toBe("_arm64.deb");
  });

  it("macOS has x64 and ARM64", () => {
    expect(Object.keys(platforms.macOS.files)).toEqual(["x64", "ARM64"]);
    expect(platforms.macOS.files.x64).toBe("_x64.dmg");
    expect(platforms.macOS.files.ARM64).toBe("_aarch64.dmg");
  });
});

describe("allFiles", () => {
  it("contains all file suffixes from all platforms", () => {
    expect(allFiles).toHaveLength(5);
    expect(allFiles).toContain("_x64-setup.exe");
    expect(allFiles).toContain("_amd64.deb");
    expect(allFiles).toContain("_arm64.deb");
    expect(allFiles).toContain("_x64.dmg");
    expect(allFiles).toContain("_aarch64.dmg");
  });
});

describe("filterReleases", () => {
  const makeAsset = (name) => ({
    name,
    browser_download_url: `https://example.com/${name}`,
  });

  const makeRelease = (overrides) => ({
    tag_name: "v1.0.0",
    prerelease: false,
    assets: [],
    html_url: "https://example.com/release",
    ...overrides,
  });

  it("keeps stable releases with matching assets", () => {
    const releases = [
      makeRelease({
        tag_name: "v1.0.0",
        assets: [makeAsset("headwater_1.0.0_x64-setup.exe")],
      }),
    ];
    const result = filterReleases([releases]);
    expect(result).toHaveLength(1);
    expect(result[0].tag_name).toBe("v1.0.0");
  });

  it("filters out prereleases", () => {
    const releases = [
      makeRelease({
        tag_name: "v2.0.0-beta",
        prerelease: true,
        assets: [makeAsset("headwater_2.0.0_x64-setup.exe")],
      }),
    ];
    const result = filterReleases([releases]);
    expect(result).toHaveLength(0);
  });

  it("filters out releases with no matching assets", () => {
    const releases = [
      makeRelease({
        tag_name: "v1.0.0",
        assets: [makeAsset("unrelated-file.zip")],
      }),
    ];
    const result = filterReleases([releases]);
    expect(result).toHaveLength(0);
  });

  it("flattens multiple repo release lists", () => {
    const repo1 = [
      makeRelease({
        tag_name: "v1.0.0",
        assets: [makeAsset("app_x64-setup.exe")],
      }),
    ];
    const repo2 = [
      makeRelease({
        tag_name: "v1.1.0",
        assets: [makeAsset("app_amd64.deb")],
      }),
    ];
    const result = filterReleases([repo1, repo2]);
    expect(result).toHaveLength(2);
  });

  it("matches assets by suffix", () => {
    const releases = [
      makeRelease({
        assets: [
          makeAsset("headwater_0.3.4_amd64.deb"),
          makeAsset("headwater_0.3.4_arm64.deb"),
          makeAsset("headwater_0.3.4_x64.dmg"),
          makeAsset("headwater_0.3.4_aarch64.dmg"),
          makeAsset("headwater_0.3.4_x64-setup.exe"),
        ],
      }),
    ];
    const result = filterReleases([releases]);
    expect(result).toHaveLength(1);
  });

  it("returns empty array for empty input", () => {
    expect(filterReleases([])).toEqual([]);
    expect(filterReleases([[]])).toEqual([]);
  });
});
