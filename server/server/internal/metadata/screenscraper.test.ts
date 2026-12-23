import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MetadataSource } from "~/prisma/client/enums";

import { ScreenScraperProvider } from "./screenscraper";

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
  header: {
    APIversion: "v2",
    commandRequested: "jeuRecherche.php",
    success: "true",
    error: "",
  },
  response: {
    jeux: {
      jeu: [
        {
          id: "123",
          noms: [
            { langue: "en", text: "Super Mario Bros.", region: "wor" },
            { langue: "fr", text: "Super Mario Bros.", region: "fr" },
          ],
          systemeid: "3",
          synopsis: [
            { langue: "en", text: "A classic platformer" },
            { langue: "fr", text: "Un jeu de plateforme classique" },
          ],
          dates: [{ langue: "en", text: "1985", region: "wor" }],
          medias: [
            {
              type: "box-2D",
              url: "https://www.screenscraper.fr/media/box2d/123.png",
              format: "png",
            },
          ],
        },
        {
          id: "456",
          noms: [{ langue: "en", text: "Super Mario Bros. 2", region: "wor" }],
          systemeid: "3",
          dates: [{ langue: "en", text: "1988", region: "wor" }],
        },
      ],
    },
  },
};

const mockGameInfoResponse = {
  header: {
    APIversion: "v2",
    commandRequested: "jeuInfos.php",
    success: "true",
    error: "",
  },
  response: {
    jeu: {
      id: "123",
      noms: [
        { langue: "en", text: "Super Mario Bros.", region: "wor" },
        { langue: "fr", text: "Super Mario Bros.", region: "fr" },
        { langue: "en", text: "Super Mario Bros.", region: "us" },
      ],
      systemeid: "3",
      systeme: {
        id: "3",
        noms: [{ langue: "en", text: "Nintendo Entertainment System" }],
      },
      editeur: { id: "1", text: "Nintendo" },
      developpeur: { id: "2", text: "Nintendo R&D4" },
      joueurs: "1-2",
      note: { text: "18" },
      genres: [
        {
          id: "1",
          noms: [
            { langue: "en", text: "Platform" },
            { langue: "fr", text: "Plateforme" },
          ],
        },
        {
          id: "2",
          noms: [{ langue: "en", text: "Action" }],
        },
      ],
      synopsis: [
        {
          langue: "en",
          text: "Super Mario Bros. is a platform game developed and published by Nintendo.",
        },
        { langue: "fr", text: "Super Mario Bros. est un jeu de plateforme." },
      ],
      dates: [
        { langue: "en", text: "1985-09-13", region: "wor" },
        { langue: "en", text: "1985-10-18", region: "us" },
        { langue: "fr", text: "1986-09-01", region: "fr" },
      ],
      medias: [
        {
          type: "box-2D",
          url: "https://www.screenscraper.fr/media/box2d/123.png",
          format: "png",
          region: "wor",
        },
        {
          type: "box-3D",
          url: "https://www.screenscraper.fr/media/box3d/123.png",
          format: "png",
        },
        {
          type: "ss",
          url: "https://www.screenscraper.fr/media/ss/123-1.png",
          format: "png",
        },
        {
          type: "ss",
          url: "https://www.screenscraper.fr/media/ss/123-2.png",
          format: "png",
        },
        {
          type: "wheel",
          url: "https://www.screenscraper.fr/media/wheel/123.png",
          format: "png",
        },
        {
          type: "marquee",
          url: "https://www.screenscraper.fr/media/marquee/123.png",
          format: "png",
        },
      ],
      classifications: [{ type: "pegi", text: "3" }],
    },
  },
};

describe("ScreenScraperProvider", () => {
  let provider: ScreenScraperProvider;
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      SCREENSCRAPER_DEV_ID: "test-dev-id",
      SCREENSCRAPER_DEV_PASSWORD: "test-dev-password",
    };
    provider = new ScreenScraperProvider();
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("constructor", () => {
    it("throws when SCREENSCRAPER_DEV_ID is missing", () => {
      process.env = { ...originalEnv };
      delete process.env.SCREENSCRAPER_DEV_ID;
      process.env.SCREENSCRAPER_DEV_PASSWORD = "test";
      expect(() => new ScreenScraperProvider()).toThrow(
        "Missing config item SCREENSCRAPER_DEV_ID",
      );
    });

    it("throws when SCREENSCRAPER_DEV_PASSWORD is missing", () => {
      process.env = { ...originalEnv };
      process.env.SCREENSCRAPER_DEV_ID = "test";
      delete process.env.SCREENSCRAPER_DEV_PASSWORD;
      expect(() => new ScreenScraperProvider()).toThrow(
        "Missing config item SCREENSCRAPER_DEV_PASSWORD",
      );
    });

    it("creates provider with required credentials", () => {
      expect(() => new ScreenScraperProvider()).not.toThrow();
    });

    it("accepts optional user credentials", () => {
      process.env.SCREENSCRAPER_USER_ID = "user";
      process.env.SCREENSCRAPER_USER_PASSWORD = "pass";
      expect(() => new ScreenScraperProvider()).not.toThrow();
    });
  });

  describe("name and source", () => {
    it("returns correct name", () => {
      expect(provider.name()).toBe("ScreenScraper");
    });

    it("returns correct source", () => {
      expect(provider.source()).toBe(MetadataSource.ScreenScraper);
    });
  });

  describe("search", () => {
    it("returns search results", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Super Mario");

      expect(results).toHaveLength(2);
      expect(results[0].id).toBe("123");
      expect(results[0].name).toBe("Super Mario Bros.");
      expect(results[0].year).toBe(1985);
      expect(results[1].id).toBe("456");
      expect(results[1].name).toBe("Super Mario Bros. 2");
      expect(results[1].year).toBe(1988);
    });

    it("includes cover as icon", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Super Mario");

      expect(results[0].icon).toBe(
        "https://www.screenscraper.fr/media/box2d/123.png",
      );
    });

    it("sends dev credentials as query parameters", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("devid=test-dev-id"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("devpassword=test-dev-password"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("output=json"),
        expect.anything(),
      );
    });

    it("includes user credentials when configured", async () => {
      process.env.SCREENSCRAPER_USER_ID = "user123";
      process.env.SCREENSCRAPER_USER_PASSWORD = "pass456";
      provider = new ScreenScraperProvider();
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Test");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("ssid=user123"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("sspassword=pass456"),
        expect.anything(),
      );
    });

    it("uses jeuRecherche.php endpoint", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      await provider.search("Super Mario");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("jeuRecherche.php"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("recherche=Super+Mario"),
        expect.anything(),
      );
    });

    it("returns empty array on API error", async () => {
      mockFetch.mockResolvedValueOnce({
        header: {
          APIversion: "v2",
          commandRequested: "jeuRecherche.php",
          success: "false",
          error: "Invalid credentials",
        },
      });

      const results = await provider.search("Test");

      expect(results).toEqual([]);
    });

    it("returns empty array on fetch error", async () => {
      mockFetch.mockRejectedValueOnce(new Error("Network error"));

      const results = await provider.search("Test");

      expect(results).toEqual([]);
    });

    it("handles single game result (not array)", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "true", error: "" },
        response: {
          jeux: {
            jeu: {
              id: "789",
              noms: [{ langue: "en", text: "Single Game" }],
            },
          },
        },
      });

      const results = await provider.search("Single");

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe("789");
      expect(results[0].name).toBe("Single Game");
    });

    it("prefers English names over French", async () => {
      mockFetch.mockResolvedValueOnce(mockSearchResponse);

      const results = await provider.search("Super Mario");

      // Should pick English name, not French
      expect(results[0].name).toBe("Super Mario Bros.");
    });

    it("handles games with no media", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "true", error: "" },
        response: {
          jeux: {
            jeu: [
              {
                id: "1",
                noms: [{ langue: "en", text: "No Media Game" }],
              },
            ],
          },
        },
      });

      const results = await provider.search("No Media");

      expect(results[0].icon).toBe("");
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
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1", name: "Nintendo" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Super Mario Bros.",
        company,
        createObject,
      });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("jeuInfos.php"),
        expect.anything(),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("jeuid=123"),
        expect.anything(),
      );

      expect(result.id).toBe("123");
      expect(result.name).toBe("Super Mario Bros.");
      expect(result.released.getFullYear()).toBe(1985);
    });

    it("prefers worldwide English name", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Fallback",
        company,
        createObject,
      });

      // Should pick the "wor" region English name
      expect(result.name).toBe("Super Mario Bros.");
    });

    it("uses box-2D as cover", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.coverId).toBe(
        "obj-https://www.screenscraper.fr/media/box2d/123.png",
      );
    });

    it("uses wheel art as icon when available", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.icon).toBe(
        "obj-https://www.screenscraper.fr/media/wheel/123.png",
      );
    });

    it("uses marquee as banner when available", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.bannerId).toBe(
        "obj-https://www.screenscraper.fr/media/marquee/123.png",
      );
    });

    it("includes cover and screenshots in images", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      // Cover + 2 screenshots = 3 images
      expect(result.images).toHaveLength(3);
    });

    it("looks up developer and publisher", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      const mockDev = { id: "dev-1", name: "Nintendo R&D4" };
      const mockPub = { id: "pub-1", name: "Nintendo" };
      company.mockResolvedValueOnce(mockDev).mockResolvedValueOnce(mockPub);

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(company).toHaveBeenCalledWith("Nintendo R&D4");
      expect(company).toHaveBeenCalledWith("Nintendo");
      expect(result.developers).toContain(mockDev);
      expect(result.publishers).toContain(mockPub);
    });

    it("maps genres to tags (English preferred)", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.tags).toContain("Platform");
      expect(result.tags).toContain("Action");
      expect(result.tags).not.toContain("Plateforme");
    });

    it("maps note to reviews (0-20 scale normalized to 0-1)", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.reviews).toHaveLength(1);
      expect(result.reviews[0].mReviewRating).toBe(0.9); // 18 / 20
      expect(result.reviews[0].metadataSource).toBe(
        MetadataSource.ScreenScraper,
      );
    });

    it("prefers English synopsis", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      expect(result.description).toContain("platform game");
      expect(result.description).not.toContain("jeu de plateforme");
    });

    it("uses earliest/wor release date", async () => {
      mockFetch.mockResolvedValueOnce(mockGameInfoResponse);
      company.mockResolvedValue({ id: "comp-1" });

      const result = await provider.fetchGame({
        id: "123",
        name: "Test",
        company,
        createObject,
      });

      // Should use the "wor" date (1985-09-13), not US or FR
      expect(result.released.getFullYear()).toBe(1985);
      expect(result.released.getMonth()).toBe(8); // September (0-indexed)
    });

    it("falls back to jdenticon when no media", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "true", error: "" },
        response: {
          jeu: {
            id: "1",
            noms: [{ langue: "en", text: "No Media Game" }],
          },
        },
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "No Media Game",
        company,
        createObject,
      });

      expect(result.coverId).toBeDefined();
      expect(result.icon).toBeDefined();
      expect(result.bannerId).toBeDefined();
    });

    it("throws when game not found", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "false", error: "Game not found" },
      });

      await expect(
        provider.fetchGame({
          id: "999",
          name: "Nonexistent",
          company,
          createObject,
        }),
      ).rejects.toThrow("No game found on ScreenScraper");
    });

    it("handles game with no developer/publisher", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "true", error: "" },
        response: {
          jeu: {
            id: "1",
            noms: [{ langue: "en", text: "Indie Game" }],
          },
        },
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "Indie Game",
        company,
        createObject,
      });

      expect(result.developers).toEqual([]);
      expect(result.publishers).toEqual([]);
      expect(company).not.toHaveBeenCalled();
    });

    it("handles year-only date format", async () => {
      mockFetch.mockResolvedValueOnce({
        header: { success: "true", error: "" },
        response: {
          jeu: {
            id: "1",
            noms: [{ langue: "en", text: "Old Game" }],
            dates: [{ langue: "en", text: "1985", region: "wor" }],
          },
        },
      });

      const result = await provider.fetchGame({
        id: "1",
        name: "Old Game",
        company,
        createObject,
      });

      expect(result.released.getFullYear()).toBe(1985);
    });
  });

  describe("fetchCompany", () => {
    it("returns undefined (no company search on ScreenScraper)", async () => {
      const result = await provider.fetchCompany({
        query: "Nintendo",
        createObject: vi.fn(),
      });

      expect(result).toBeUndefined();
    });
  });
});
