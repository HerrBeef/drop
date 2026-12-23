import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MetadataSource } from "~/prisma/client/enums";

import { ItchIoProvider } from "./itch";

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
  page: 1,
  per_page: 20,
  games: [
    {
      id: 123,
      title: "Celeste",
      url: "https://mattmakesgames.itch.io/celeste",
      short_text: "A challenging platformer",
      cover_url: "https://img.itch.zone/cover.gif",
      still_cover_url: "https://img.itch.zone/cover.png",
      published_at: "2018-01-25T00:00:00Z",
      classification: "game",
      type: "default",
      user: {
        id: 456,
        username: "mattmakesgames",
        display_name: "Matt Makes Games",
        url: "https://mattmakesgames.itch.io",
        cover_url: "https://img.itch.zone/user.png",
      },
    },
    {
      id: 789,
      title: "Some Tool",
      url: "https://example.itch.io/tool",
      short_text: "A tool",
      classification: "tool",
    },
  ],
};

const mockGetGameResponse = {
  game: {
    id: 123,
    title: "Celeste",
    url: "https://mattmakesgames.itch.io/celeste",
    short_text: "A challenging platformer about climbing a mountain",
    cover_url: "https://img.itch.zone/cover.gif",
    still_cover_url: "https://img.itch.zone/cover.png",
    published_at: "2018-01-25T00:00:00Z",
    classification: "game",
    type: "default",
    user: {
      id: 456,
      username: "mattmakesgames",
      display_name: "Matt Makes Games",
      url: "https://mattmakesgames.itch.io",
      cover_url: "https://img.itch.zone/user.png",
    },
  },
};

const mockSearchUsersResponse = {
  page: 1,
  per_page: 20,
  users: [
    {
      id: 456,
      username: "mattmakesgames",
      display_name: "Matt Makes Games",
      url: "https://mattmakesgames.itch.io",
      cover_url: "https://img.itch.zone/user.gif",
      still_cover_url: "https://img.itch.zone/user.png",
      developer: true,
    },
  ],
};

describe("ItchIoProvider", () => {
  let provider: ItchIoProvider;
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, ITCHIO_API_KEY: "test-api-key" };
    provider = new ItchIoProvider();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("constructor", () => {
    it("throws when ITCHIO_API_KEY is missing", () => {
      process.env = { ...originalEnv };
      delete process.env.ITCHIO_API_KEY;
      expect(() => new ItchIoProvider()).toThrow(
        "Missing config item ITCHIO_API_KEY",
      );
    });

    it("creates provider when API key is set", () => {
      expect(() => new ItchIoProvider()).not.toThrow();
    });
  });

  describe("name and source", () => {
    it("returns correct name", () => {
      expect(provider.name()).toBe("itch.io");
    });

    it("returns correct source", () => {
      expect(provider.source()).toBe(MetadataSource.ItchIo);
    });
  });

  describe("search", () => {
    it("returns search results filtered to games only", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Celeste");

      // Should filter out the "tool" classification
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe("123");
      expect(results[0].name).toBe("Celeste");
      expect(results[0].description).toBe("A challenging platformer");
      expect(results[0].year).toBe(2018);
    });

    it("prefers still_cover_url over cover_url for icon", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Celeste");

      expect(results[0].icon).toBe("https://img.itch.zone/cover.png");
    });

    it("sends correct authorization header", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/search/games?query=Test"),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer test-api-key",
          }),
        }),
      );
    });

    it("returns empty array on API error", async () => {
      mockFetch.mockResolvedValueOnce({ errors: ["Invalid API key"] });

      const results = await provider.search("Test");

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

    it("supports camelCase field names", async () => {
      mockFetch.mockResolvedValueOnce({
        page: 1,
        perPage: 20,
        games: [
          {
            id: 123,
            title: "Test Game",
            shortText: "A test",
            coverUrl: "https://example.com/cover.png",
            publishedAt: "2020-06-15T00:00:00Z",
            classification: "game",
          },
        ],
      });

      const results = await provider.search("Test");

      expect(results).toHaveLength(1);
      expect(results[0].description).toBe("A test");
      expect(results[0].icon).toBe("https://example.com/cover.png");
      expect(results[0].year).toBe(2020);
    });
  });

  describe("fetchGame", () => {
    const createObject = vi
      .fn()
      .mockImplementation((url: string) => `obj-${url}`);
    const company = vi.fn();

    beforeEach(() => {
      createObject.mockClear();
      company.mockClear();
    });

    it("fetches game details and maps metadata", async () => {
      mockFetch.mockResolvedValueOnce(mockGetGameResponse);
      company.mockResolvedValueOnce({ id: "comp-1", name: "Matt Makes Games" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Celeste",
        company,
        createObject,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/games/123"),
        expect.anything(),
      );

      expect(result.id).toBe("123");
      expect(result.name).toBe("Celeste");
      expect(result.shortDescription).toBe(
        "A challenging platformer about climbing a mountain",
      );
      expect(result.description).toBe(
        "A challenging platformer about climbing a mountain",
      );
      expect(result.released.getFullYear()).toBe(2018);
    });

    it("prefers still_cover_url for cover image", async () => {
      mockFetch.mockResolvedValueOnce(mockGetGameResponse);
      company.mockResolvedValueOnce({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Celeste",
        company,
        createObject,
      });

      expect(createObject).toHaveBeenCalledWith(
        "https://img.itch.zone/cover.png",
      );
      expect(result.coverId).toBe("obj-https://img.itch.zone/cover.png");
    });

    it("uses cover for icon and banner", async () => {
      mockFetch.mockResolvedValueOnce(mockGetGameResponse);
      company.mockResolvedValueOnce({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Celeste",
        company,
        createObject,
      });

      expect(result.icon).toBe(result.coverId);
      expect(result.bannerId).toBe(result.coverId);
      expect(result.images).toContain(result.coverId);
    });

    it("looks up creator as both developer and publisher", async () => {
      mockFetch.mockResolvedValueOnce(mockGetGameResponse);
      const mockCompany = { id: "comp-1", name: "Matt Makes Games" };
      company.mockResolvedValueOnce(mockCompany);

      const result = await provider.fetchGame({
        id: "123",
        name: "Celeste",
        company,
        createObject,
      });

      expect(company).toHaveBeenCalledWith("Matt Makes Games");
      expect(result.developers).toContain(mockCompany);
      expect(result.publishers).toContain(mockCompany);
    });

    it("falls back to jdenticon when no cover available", async () => {
      mockFetch.mockResolvedValueOnce({
        game: {
          id: 123,
          title: "No Cover Game",
          short_text: "A game",
        },
      });

      const result = await provider.fetchGame({
        id: "123",
        name: "No Cover Game",
        company,
        createObject,
      });

      expect(result.coverId).toBeDefined();
      expect(result.icon).toBeDefined();
      expect(result.bannerId).toBeDefined();
    });

    it("throws when game not found", async () => {
      mockFetch.mockResolvedValueOnce({ errors: ["Game not found"] });

      await expect(
        provider.fetchGame({
          id: "999",
          name: "Nonexistent",
          company,
          createObject,
        }),
      ).rejects.toThrow("No game found on itch.io");
    });

    it("handles missing creator gracefully", async () => {
      mockFetch.mockResolvedValueOnce({
        game: {
          id: 123,
          title: "No Creator Game",
          short_text: "A game",
          cover_url: "https://example.com/cover.png",
        },
      });

      const result = await provider.fetchGame({
        id: "123",
        name: "No Creator Game",
        company,
        createObject,
      });

      expect(result.developers).toEqual([]);
      expect(result.publishers).toEqual([]);
      expect(company).not.toHaveBeenCalled();
    });
  });

  describe("fetchCompany", () => {
    const createObject = vi
      .fn()
      .mockImplementation((url: string) => `obj-${url}`);

    beforeEach(() => {
      createObject.mockClear();
    });

    it("finds creator by exact username match", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchUsersResponse);

      const result = await provider.fetchCompany({
        query: "mattmakesgames",
        createObject,
      });

      expect(result).toBeDefined();
      expect(result?.id).toBe("456");
      expect(result?.name).toBe("Matt Makes Games");
      expect(result?.website).toBe("https://mattmakesgames.itch.io");
    });

    it("finds creator by display name match", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchUsersResponse);

      const result = await provider.fetchCompany({
        query: "Matt Makes Games",
        createObject,
      });

      expect(result).toBeDefined();
      expect(result?.name).toBe("Matt Makes Games");
    });

    it("prefers still_cover_url for logo", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchUsersResponse);

      const result = await provider.fetchCompany({
        query: "mattmakesgames",
        createObject,
      });

      expect(createObject).toHaveBeenCalledWith(
        "https://img.itch.zone/user.png",
      );
      expect(result?.logo).toBe("obj-https://img.itch.zone/user.png");
    });

    it("returns undefined when no users found", async () => {
      mockFetch.mockResolvedValueOnce({ users: [] });

      const result = await provider.fetchCompany({
        query: "nonexistent",
        createObject,
      });

      expect(result).toBeUndefined();
    });

    it("returns undefined on API error", async () => {
      mockFetch.mockResolvedValueOnce({ errors: ["Invalid API key"] });

      const result = await provider.fetchCompany({
        query: "test",
        createObject,
      });

      expect(result).toBeUndefined();
    });

    it("falls back to jdenticon when no cover available", async () => {
      mockFetch.mockResolvedValueOnce({
        users: [
          {
            id: 789,
            username: "nocover",
            display_name: "No Cover Dev",
            url: "https://nocover.itch.io",
          },
        ],
      });

      const result = await provider.fetchCompany({
        query: "nocover",
        createObject,
      });

      expect(result?.logo).toBeDefined();
    });
  });
});
