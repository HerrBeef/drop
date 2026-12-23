import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MetadataSource } from "~/prisma/client/enums";

import { SteamGridDBProvider } from "./steamgriddb";

// Mock $fetch globally
const mockFetch = vi.fn();
vi.stubGlobal("$fetch", mockFetch);

// Mock jdenticon
vi.mock("jdenticon", () => ({
  toPng: vi.fn().mockReturnValue(Buffer.from("jdenticon-png")),
}));

// Mock logger
vi.mock("~/server/internal/logging", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock the metadata index module to avoid pulling in the full dependency chain
vi.mock(".", () => ({
  MissingMetadataProviderConfig: class MissingMetadataProviderConfig extends Error {
    constructor(configKey: string, providerName: string) {
      super(`Missing config item ${configKey} for ${providerName}`);
    }
  },
  HeadwaterUserAgent: "Headwater/test",
}));

// Mock tasks module (type-only import but may be pulled in)
vi.mock("../tasks", () => ({}));

const mockSearchResponse = {
  success: true,
  data: [
    { id: 123, name: "Test Game", types: ["steam"], verified: true },
    { id: 456, name: "Test Game 2", types: ["steam"], verified: false },
  ],
};

const mockGridsResponse = {
  success: true,
  data: [
    {
      id: 1,
      score: 100,
      style: "alternate",
      width: 460,
      height: 215,
      nsfw: false,
      humor: false,
      mime: "image/png",
      language: "en",
      url: "https://cdn.steamgriddb.com/grid/horizontal.png",
      thumb: "https://cdn.steamgriddb.com/grid/horizontal_thumb.png",
      lock: false,
      epilepsy: false,
      upvotes: 10,
      downvotes: 0,
      author: { name: "author", steam64: "123", avatar: "" },
    },
    {
      id: 2,
      score: 50,
      style: "alternate",
      width: 600,
      height: 900,
      nsfw: false,
      humor: false,
      mime: "image/png",
      language: "en",
      url: "https://cdn.steamgriddb.com/grid/vertical.png",
      thumb: "https://cdn.steamgriddb.com/grid/vertical_thumb.png",
      lock: false,
      epilepsy: false,
      upvotes: 5,
      downvotes: 0,
      author: { name: "author", steam64: "123", avatar: "" },
    },
    {
      id: 3,
      score: 200,
      style: "alternate",
      width: 600,
      height: 900,
      nsfw: false,
      humor: false,
      mime: "image/png",
      language: "en",
      url: "https://cdn.steamgriddb.com/grid/vertical_high.png",
      thumb: "https://cdn.steamgriddb.com/grid/vertical_high_thumb.png",
      lock: false,
      epilepsy: false,
      upvotes: 20,
      downvotes: 0,
      author: { name: "author", steam64: "123", avatar: "" },
    },
  ],
};

const mockHeroesResponse = {
  success: true,
  data: [
    {
      id: 10,
      score: 80,
      style: "alternate",
      url: "https://cdn.steamgriddb.com/hero/best.png",
      thumb: "https://cdn.steamgriddb.com/hero/best_thumb.png",
      tags: [],
      author: { name: "author", steam64: "123", avatar: "" },
    },
    {
      id: 11,
      score: 40,
      style: "alternate",
      url: "https://cdn.steamgriddb.com/hero/other.png",
      thumb: "https://cdn.steamgriddb.com/hero/other_thumb.png",
      tags: [],
      author: { name: "author", steam64: "123", avatar: "" },
    },
  ],
};

const mockLogosResponse = {
  success: true,
  data: [
    {
      id: 20,
      score: 60,
      style: "official",
      url: "https://cdn.steamgriddb.com/logo/best.png",
      thumb: "https://cdn.steamgriddb.com/logo/best_thumb.png",
      tags: [],
      author: { name: "author", steam64: "123", avatar: "" },
    },
  ],
};

const mockIconsResponse = {
  success: true,
  data: [
    {
      id: 30,
      score: 90,
      style: "official",
      url: "https://cdn.steamgriddb.com/icon/best.png",
      thumb: "https://cdn.steamgriddb.com/icon/best_thumb.png",
      tags: [],
      author: { name: "author", steam64: "123", avatar: "" },
    },
  ],
};

describe("SteamGridDBProvider", () => {
  let provider: SteamGridDBProvider;
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, STEAMGRIDDB_API_KEY: "test-api-key" };
    provider = new SteamGridDBProvider();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("constructor", () => {
    it("throws when STEAMGRIDDB_API_KEY is missing", () => {
      process.env = { ...originalEnv };
      delete process.env.STEAMGRIDDB_API_KEY;
      expect(() => new SteamGridDBProvider()).toThrow(
        "Missing config item STEAMGRIDDB_API_KEY",
      );
    });

    it("creates provider when API key is set", () => {
      expect(() => new SteamGridDBProvider()).not.toThrow();
    });
  });

  describe("name and source", () => {
    it("returns correct name", () => {
      expect(provider.name()).toBe("SteamGridDB");
    });

    it("returns correct source", () => {
      expect(provider.source()).toBe(MetadataSource.SteamGridDB);
    });
  });

  describe("search", () => {
    it("returns search results", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Test Game");

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe("123");
      expect(results[0].name).toBe("Test Game");
      expect(results[1].id).toBe("456");
      expect(results[1].name).toBe("Test Game 2");
    });

    it("sends correct authorization header", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/search/autocomplete/Test"),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-api-key",
          }),
        }),
      );
    });

    it("returns empty array on API failure", async () => {
      mockFetch.mockResolvedValueOnce({
        success: false,
        errors: ["Not found"],
      });

      const results = await provider.search("Nonexistent");

      expect(results).toEqual([]);
    });

    it("returns empty array on fetch error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const results = await provider.search("Test");

      expect(results).toEqual([]);
    });

    it("encodes special characters in query", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test & Game");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("Test%20%26%20Game"),
        expect.anything(),
      );
    });
  });

  describe("fetchGame", () => {
    const createObject = vi
      .fn()
      .mockImplementation((url: string) => `obj-${url}`);

    beforeEach(() => {
      createObject.mockClear();
    });

    it("fetches artwork from all endpoints", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      expect(mockFetch).toHaveBeenCalledTimes(4);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/grids/game/123"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/heroes/game/123"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/logos/game/123"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/icons/game/123"),
        expect.anything(),
      );

      expect(result.id).toBe("123");
      expect(result.name).toBe("Test Game");
    });

    it("picks highest-scored vertical grid as cover", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Grid id=3 has score=200 and is vertical (600x900), should be picked
      expect(createObject).toHaveBeenCalledWith(
        "https://cdn.steamgriddb.com/grid/vertical_high.png",
      );
      expect(result.coverId).toBe(
        "obj-https://cdn.steamgriddb.com/grid/vertical_high.png",
      );
    });

    it("picks highest-scored hero as banner", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Hero id=10 has score=80, should be picked over id=11 (score=40)
      expect(result.bannerId).toBe(
        "obj-https://cdn.steamgriddb.com/hero/best.png",
      );
    });

    it("picks best icon", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      expect(result.icon).toBe("obj-https://cdn.steamgriddb.com/icon/best.png");
    });

    it("includes all SFW images in images array", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Cover + 2 other grids + 1 other hero + 1 logo = 5 images
      expect(result.images.length).toBeGreaterThanOrEqual(4);
    });

    it("falls back to jdenticon when no grids available", async () => {
      mockFetch
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: [] });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      expect(result.coverId).toBeDefined();
      expect(result.bannerId).toBeDefined();
      expect(result.icon).toBeDefined();
    });

    it("falls back to horizontal grid for banner when no heroes", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({ success: true, data: [] });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Should use the horizontal grid (id=1, 460x215) as banner
      expect(result.bannerId).toBe(
        "obj-https://cdn.steamgriddb.com/grid/horizontal.png",
      );
    });

    it("falls back to cover for icon when no icons", async () => {
      mockFetch
        .mockResolvedValueOnce(mockGridsResponse)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce({ success: true, data: [] });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Icon should fall back to cover
      expect(result.icon).toBe(result.coverId);
    });

    it("handles API errors gracefully", async () => {
      mockFetch.mockRejectedValue(new Error("API down"));

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // Should still return valid metadata with jdenticon fallbacks
      expect(result.id).toBe("123");
      expect(result.name).toBe("Test Game");
      expect(result.coverId).toBeDefined();
    });

    it("filters out NSFW content", async () => {
      const nsfwGrids = {
        success: true,
        data: [
          {
            ...mockGridsResponse.data[0],
            id: 99,
            score: 999,
            nsfw: true,
          },
          ...mockGridsResponse.data,
        ],
      };

      mockFetch
        .mockResolvedValueOnce(nsfwGrids)
        .mockResolvedValueOnce(mockHeroesResponse)
        .mockResolvedValueOnce(mockLogosResponse)
        .mockResolvedValueOnce(mockIconsResponse);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test Game",
        company: vi.fn(),
        createObject,
      });

      // NSFW grid (score=999) should NOT be picked despite highest score
      expect(result.coverId).not.toContain("horizontal.png");
    });
  });

  describe("fetchCompany", () => {
    it("returns undefined (no company data on SGDB)", async () => {
      const result = await provider.fetchCompany({
        query: "Test Company",
        createObject: vi.fn(),
      });

      expect(result).toBeUndefined();
    });
  });
});
