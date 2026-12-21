import { describe, it, expect, beforeEach, vi } from "vitest";
import gameSizeManager from "./index";

const mocks = vi.hoisted(() => ({
  createDownloadManifestDetails: vi.fn(),
  gameVersionFindUnique: vi.fn(),
  gameVersionFindMany: vi.fn(),
}));

vi.mock("~/server/internal/cache", () => ({
  default: {
    createCache: () => {
      const store = new Map<string, unknown>();
      return {
        has: (key: string) => Promise.resolve(store.has(key)),
        get: (key: string) => Promise.resolve(store.get(key)),
        set: (key: string, value: unknown) => {
          store.set(key, value);
          return Promise.resolve();
        },
      };
    },
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    gameVersion: {
      findUnique: mocks.gameVersionFindUnique,
      findMany: mocks.gameVersionFindMany,
    },
  },
}));

vi.mock("~/server/internal/library/manifest", () => ({
  createDownloadManifestDetails: mocks.createDownloadManifestDetails,
}));

describe("gameSizeManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getVersionSize", () => {
    it("returns download and install size from the manifest", async () => {
      mocks.createDownloadManifestDetails.mockResolvedValue({
        downloadSize: 500,
        installSize: 1000,
      });

      const result = await gameSizeManager.getVersionSize("v-cache-miss");

      expect(result).toEqual({
        downloadSize: 500,
        installSize: 1000,
        versionId: "v-cache-miss",
      });
    });

    it("returns null when the manifest creation fails", async () => {
      mocks.createDownloadManifestDetails.mockRejectedValue(
        new Error("missing"),
      );

      const result = await gameSizeManager.getVersionSize("v-fails");

      expect(result).toBeNull();
    });

    it("caches results and does not recompute", async () => {
      mocks.createDownloadManifestDetails.mockResolvedValue({
        downloadSize: 1,
        installSize: 2,
      });

      await gameSizeManager.getVersionSize("v-cached");
      await gameSizeManager.getVersionSize("v-cached");

      expect(mocks.createDownloadManifestDetails).toHaveBeenCalledTimes(1);
    });

    it("uses a distinct cache key when a previous version is given", async () => {
      mocks.createDownloadManifestDetails.mockResolvedValue({
        downloadSize: 1,
        installSize: 2,
      });

      await gameSizeManager.getVersionSize("v-delta", "v-base");
      await gameSizeManager.getVersionSize("v-delta");

      expect(mocks.createDownloadManifestDetails).toHaveBeenCalledTimes(2);
      expect(mocks.createDownloadManifestDetails).toHaveBeenCalledWith(
        "v-delta",
        "v-base",
      );
      expect(mocks.createDownloadManifestDetails).toHaveBeenCalledWith(
        "v-delta",
        undefined,
      );
    });
  });

  describe("getVersionDiskSize", () => {
    it("returns null when the version does not exist", async () => {
      mocks.gameVersionFindUnique.mockResolvedValue(null);

      const result = await gameSizeManager.getVersionDiskSize("v-missing");

      expect(result).toBeNull();
    });

    it("returns the manifest size", async () => {
      mocks.gameVersionFindUnique.mockResolvedValue({
        dropletManifest: JSON.stringify({
          version: "2",
          size: 2048,
          key: [],
          chunks: {},
        }),
      });

      const result = await gameSizeManager.getVersionDiskSize("v-sized");

      expect(result).toBe(2048);
    });
  });

  describe("getGameDiskSize", () => {
    it("sums the disk sizes of all versions", async () => {
      mocks.gameVersionFindMany.mockResolvedValue([
        { versionId: "v-sum-1" },
        { versionId: "v-sum-2" },
      ]);
      mocks.gameVersionFindUnique.mockImplementation(
        ({ where }: { where: { versionId: string } }) => {
          const sizes: Record<string, number> = {
            "v-sum-1": 100,
            "v-sum-2": 250,
          };
          const size = sizes[where.versionId];
          return Promise.resolve(
            size === undefined
              ? null
              : {
                  dropletManifest: JSON.stringify({
                    version: "2",
                    size,
                    key: [],
                    chunks: {},
                  }),
                },
          );
        },
      );

      const result = await gameSizeManager.getGameDiskSize("g-sum");

      expect(result).toBe(350);
    });

    it("skips versions without a manifest", async () => {
      mocks.gameVersionFindMany.mockResolvedValue([
        { versionId: "v-skip-1" },
        { versionId: "v-skip-2" },
      ]);
      mocks.gameVersionFindUnique.mockImplementation(
        ({ where }: { where: { versionId: string } }) =>
          Promise.resolve(
            where.versionId === "v-skip-1"
              ? {
                  dropletManifest: JSON.stringify({
                    version: "2",
                    size: 100,
                    key: [],
                    chunks: {},
                  }),
                }
              : null,
          ),
      );

      const result = await gameSizeManager.getGameDiskSize("g-skip");

      expect(result).toBe(100);
    });

    it("returns 0 for a game with no versions", async () => {
      mocks.gameVersionFindMany.mockResolvedValue([]);

      const result = await gameSizeManager.getGameDiskSize("g-empty");

      expect(result).toBe(0);
    });
  });

  describe("getGameBreakdown", () => {
    it("aggregates version sizes with display names", async () => {
      mocks.gameVersionFindMany.mockResolvedValue([
        {
          versionId: "v-bd-1",
          displayName: "Version 1",
          versionPath: "/games/g/v1",
        },
        {
          versionId: "v-bd-2",
          displayName: null,
          versionPath: "/games/g/v2",
        },
      ]);
      mocks.createDownloadManifestDetails.mockImplementation(
        (versionId: string) =>
          Promise.resolve({
            downloadSize: versionId === "v-bd-1" ? 10 : 20,
            installSize: versionId === "v-bd-1" ? 100 : 200,
          }),
      );
      mocks.gameVersionFindUnique.mockImplementation(
        ({ where }: { where: { versionId: string } }) =>
          Promise.resolve({
            dropletManifest: JSON.stringify({
              version: "2",
              size: where.versionId === "v-bd-1" ? 1000 : 2000,
              key: [],
              chunks: {},
            }),
          }),
      );

      const result = await gameSizeManager.getGameBreakdown("g-breakdown");

      expect(result).toEqual({
        diskSize: 3000,
        versions: [
          {
            versionId: "v-bd-1",
            downloadSize: 10,
            installSize: 100,
            diskSize: 1000,
            name: "Version 1",
          },
          {
            versionId: "v-bd-2",
            downloadSize: 20,
            installSize: 200,
            diskSize: 2000,
            name: "/games/g/v2",
          },
        ],
      });
    });

    it("caches the breakdown per game and version list", async () => {
      mocks.gameVersionFindMany.mockResolvedValue([
        {
          versionId: "v-bc-1",
          displayName: "V1",
          versionPath: "/games/g/v1",
        },
      ]);
      mocks.createDownloadManifestDetails.mockResolvedValue({
        downloadSize: 1,
        installSize: 2,
      });
      mocks.gameVersionFindUnique.mockResolvedValue({
        dropletManifest: JSON.stringify({
          version: "2",
          size: 3,
          key: [],
          chunks: {},
        }),
      });

      await gameSizeManager.getGameBreakdown("g-cached");
      await gameSizeManager.getGameBreakdown("g-cached");

      expect(mocks.createDownloadManifestDetails).toHaveBeenCalledTimes(1);
    });
  });
});
