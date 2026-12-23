import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MetadataSource } from "~/prisma/client/enums";

import { MobyGamesProvider } from "./mobygames";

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

const mockGameResponse = {
  games: [
    {
      game_id: 40017,
      title: "Dragon Ball Z: Budokai Tenkaichi 3",
      description:
        '<p><em>Budokai Tenkaichi 3</em> is a 1vs1 fighting game based on the anime/manga Dragon Ball by <a href="https://www.mobygames.com/person/62994/akira-toriyama/">Akira Toriyama</a>.</p><p>It includes <strong>apocalyptic battles</strong> and the essence of the Dragon Ball series.</p>',
      moby_url:
        "https://www.mobygames.com/game/40017/dragon-ball-z-budokai-tenkaichi-3/",
      moby_score: 7.5,
      num_votes: 14,
      official_url: "https://www.bandainamcoent.com/",
      genres: [
        {
          genre_category: "Basic Genres",
          genre_category_id: 1,
          genre_id: 1,
          genre_name: "Action",
        },
        {
          genre_category: "Basic Genres",
          genre_category_id: 1,
          genre_id: 2,
          genre_name: "Fighting",
        },
      ],
      platforms: [
        {
          first_release_date: "2007-10-04",
          platform_id: 7,
          platform_name: "PlayStation 2",
        },
        {
          first_release_date: "2007-11-15",
          platform_id: 3,
          platform_name: "Wii",
        },
      ],
      sample_cover: {
        height: 800,
        image:
          "https://cdn.mobygames.com/covers/5564015-dragon-ball-z-budokai-tenkaichi-3-playstation-2-front-cover.jpg",
        platforms: ["PlayStation 2"],
        thumbnail_image:
          "https://cdn.mobygames.com/74efe722-abe7-11ed-82af-02420a000136.webp",
        width: 565,
      },
      sample_screenshots: [
        {
          image: "https://cdn.mobygames.com/shots/123-screenshot1.jpg",
          thumbnail_image: "https://cdn.mobygames.com/shots/123-thumb1.jpg",
          caption: "Battle scene",
        },
        {
          image: "https://cdn.mobygames.com/shots/456-screenshot2.jpg",
          thumbnail_image: "https://cdn.mobygames.com/shots/456-thumb2.jpg",
        },
      ],
      alternate_titles: [
        {
          title: "Dragon Ball Z Sparking! Meteor",
          description: "Japanese title",
        },
      ],
    },
  ],
};

const mockSearchResponse = {
  games: [
    {
      game_id: 40017,
      title: "Dragon Ball Z: Budokai Tenkaichi 3",
      description: "<p>A fighting game</p>",
      moby_url: "https://www.mobygames.com/game/40017/...",
      platforms: [
        {
          first_release_date: "2007-10-04",
          platform_id: 7,
          platform_name: "PlayStation 2",
        },
      ],
      sample_cover: {
        height: 800,
        image: "https://cdn.mobygames.com/covers/cover.jpg",
        platforms: ["PlayStation 2"],
        thumbnail_image: "https://cdn.mobygames.com/thumb.webp",
        width: 565,
      },
    },
    {
      game_id: 101945,
      title: "Dragon Ball FighterZ",
      description: null,
      moby_url: "https://www.mobygames.com/game/101945/...",
      platforms: [
        {
          first_release_date: "2018-01-26",
          platform_id: 3,
          platform_name: "Windows",
        },
      ],
      sample_cover: {
        height: 215,
        image: "https://cdn.mobygames.com/covers/cover2.jpg",
        platforms: ["Windows"],
        thumbnail_image: "https://cdn.mobygames.com/thumb2.webp",
        width: 460,
      },
    },
  ],
};

describe("MobyGamesProvider", () => {
  let provider: MobyGamesProvider;
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, MOBYGAMES_API_KEY: "test-api-key" };
    provider = new MobyGamesProvider();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("constructor", () => {
    it("throws when MOBYGAMES_API_KEY is missing", () => {
      process.env = { ...originalEnv };
      delete process.env.MOBYGAMES_API_KEY;
      expect(() => new MobyGamesProvider()).toThrow(
        "Missing config item MOBYGAMES_API_KEY",
      );
    });

    it("creates provider when API key is set", () => {
      expect(() => new MobyGamesProvider()).not.toThrow();
    });
  });

  describe("name and source", () => {
    it("returns correct name", () => {
      expect(provider.name()).toBe("MobyGames");
    });

    it("returns correct source", () => {
      expect(provider.source()).toBe(MetadataSource.MobyGames);
    });
  });

  describe("search", () => {
    it("returns search results", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Dragon Ball");

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe("40017");
      expect(results[0].name).toBe("Dragon Ball Z: Budokai Tenkaichi 3");
      expect(results[0].year).toBe(2007);
      expect(results[1].id).toBe("101945");
      expect(results[1].name).toBe("Dragon Ball FighterZ");
      expect(results[1].year).toBe(2018);
    });

    it("includes cover thumbnail as icon", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Dragon Ball");

      expect(results[0].icon).toBe("https://cdn.mobygames.com/thumb.webp");
    });

    it("sends api_key as query parameter", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("api_key=test-api-key"),
        expect.anything(),
      );
    });

    it("uses title parameter for search", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Dragon Ball");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("title=Dragon%20Ball"),
        expect.anything(),
      );
    });

    it("returns empty array on fetch error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const results = await provider.search("Test");

      expect(results).toEqual([]);
    });

    it("returns empty array when no games found", async () => {
      mockFetch.mockResolvedValueOnce({ games: [] });

      const results = await provider.search("Nonexistent");

      expect(results).toEqual([]);
    });

    it("handles games with no description", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Dragon Ball");

      // Second game has null description
      expect(results[1].description).toBe("");
    });

    it("handles games with no cover", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "No Cover Game",
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const results = await provider.search("No Cover");

      expect(results[0].icon).toBe("");
      expect(results[0].year).toBe(0);
    });
  });

  describe("fetchGame", () => {
    const createObject = vi
      .fn()
      .mockImplementation((url: string) => `obj-${url}`);

    beforeEach(() => {
      createObject.mockClear();
    });

    it("fetches game details and maps metadata", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Dragon Ball Z: Budokai Tenkaichi 3",
        company: vi.fn(),
        createObject,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/games?id=40017"),
        expect.anything(),
      );

      expect(result.id).toBe("40017");
      expect(result.name).toBe("Dragon Ball Z: Budokai Tenkaichi 3");
      expect(result.released.getFullYear()).toBe(2007);
    });

    it("converts HTML description to markdown", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      // HTML tags should be converted
      expect(result.description).not.toContain("<p>");
      expect(result.description).not.toContain("<em>");
      expect(result.description).not.toContain("<a ");
      // Bold should be converted to markdown
      expect(result.description).toContain("**apocalyptic battles**");
      // Italic should be converted to markdown
      expect(result.description).toContain("*Budokai Tenkaichi 3*");
    });

    it("uses earliest release date across platforms", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      // PS2 released 2007-10-04, Wii released 2007-11-15 → earliest is PS2
      expect(result.released.getFullYear()).toBe(2007);
      expect(result.released.getMonth()).toBe(9); // October (0-indexed)
    });

    it("uses cover image and thumbnail", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      expect(result.coverId).toBe(
        "obj-https://cdn.mobygames.com/covers/5564015-dragon-ball-z-budokai-tenkaichi-3-playstation-2-front-cover.jpg",
      );
      expect(result.icon).toBe(
        "obj-https://cdn.mobygames.com/74efe722-abe7-11ed-82af-02420a000136.webp",
      );
    });

    it("uses first screenshot as banner when available", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      expect(result.bannerId).toBe(
        "obj-https://cdn.mobygames.com/shots/123-screenshot1.jpg",
      );
    });

    it("falls back to cover as banner when no screenshots", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            ...mockGameResponse.games[0],
            sample_screenshots: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      expect(result.bannerId).toBe(result.coverId);
    });

    it("includes cover and screenshots in images", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      // Cover + 2 screenshots = 3 images
      expect(result.images).toHaveLength(3);
    });

    it("maps genres to tags", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      expect(result.tags).toContain("Action");
      expect(result.tags).toContain("Fighting");
    });

    it("maps moby_score to reviews", async () => {
      mockFetch.mockResolvedValueOnce(mockGameResponse);

      const result = await provider.fetchGame({
        id: "40017",
        name: "Test",
        company: vi.fn(),
        createObject,
      });

      expect(result.reviews).toHaveLength(1);
      expect(result.reviews[0].mReviewRating).toBe(0.75); // 7.5 / 10
      expect(result.reviews[0].mReviewCount).toBe(14);
      expect(result.reviews[0].metadataSource).toBe(MetadataSource.MobyGames);
    });

    it("falls back to jdenticon when no cover", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "No Cover Game",
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "No Cover Game",
        company: vi.fn(),
        createObject,
      });

      expect(result.coverId).toBeDefined();
      expect(result.icon).toBeDefined();
      expect(result.bannerId).toBeDefined();
    });

    it("throws when game not found", async () => {
      mockFetch.mockResolvedValueOnce({ games: [] });

      await expect(
        provider.fetchGame({
          id: "999",
          name: "Nonexistent",
          company: vi.fn(),
          createObject,
        }),
      ).rejects.toThrow("No game found on MobyGames");
    });

    it("handles game with no genres", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "No Genres",
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "No Genres",
        company: vi.fn(),
        createObject,
      });

      expect(result.tags).toEqual([]);
    });

    it("handles game with no moby_score", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "No Score",
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "No Score",
        company: vi.fn(),
        createObject,
      });

      expect(result.reviews).toEqual([]);
    });
  });

  describe("fetchCompany", () => {
    it("returns undefined (no company search on MobyGames)", async () => {
      const result = await provider.fetchCompany({
        query: "Test Company",
        createObject: vi.fn(),
      });

      expect(result).toBeUndefined();
    });
  });

  describe("htmlToMarkdown", () => {
    it("converts basic HTML elements", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "Test",
            description:
              '<p>Hello <strong>world</strong> and <em>friends</em></p><p>Second paragraph with <a href="http://example.com">a link</a></p>',
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "Test",
        company: vi.fn(),
        createObject: vi.fn().mockReturnValue("obj-1"),
      });

      expect(result.description).toContain("**world**");
      expect(result.description).toContain("*friends*");
      expect(result.description).toContain("a link");
      expect(result.description).not.toContain("<");
    });

    it("decodes HTML entities", async () => {
      mockFetch.mockResolvedValueOnce({
        games: [
          {
            game_id: 1,
            title: "Test",
            description: "<p>Tom &amp; Jerry &lt;3&nbsp;&#39;quotes&#39;</p>",
            moby_url: "https://example.com",
            platforms: [],
          },
        ],
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "Test",
        company: vi.fn(),
        createObject: vi.fn().mockReturnValue("obj-1"),
      });

      expect(result.description).toContain("Tom & Jerry");
      expect(result.description).toContain("<3");
      expect(result.description).toContain("'quotes'");
    });
  });
});
