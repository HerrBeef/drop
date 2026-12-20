import { describe, it, expect } from "vitest";
import {
  parseWikiStringArray,
  parseTS,
  parseWebsitesGetFirst,
  compileTags,
} from "./parser";
import type { PCGamingWikiGame } from "./types";

describe("parseWikiStringArray", () => {
  it("parses comma-separated string", () => {
    const result = parseWikiStringArray("Action,Adventure,RPG");
    expect(result).toEqual(["Action", "Adventure", "RPG"]);
  });

  it("parses array input", () => {
    const result = parseWikiStringArray(["Action", "Adventure", "RPG"]);
    expect(result).toEqual(["Action", "Adventure", "RPG"]);
  });

  it("removes Company: prefix", () => {
    const result = parseWikiStringArray(
      "Company:Digerati Distribution,Company:Greylock Studio",
    );
    expect(result).toEqual(["Digerati Distribution", "Greylock Studio"]);
  });

  it("filters empty values from arrays", () => {
    const result = parseWikiStringArray(["Action", "", "Adventure", ""]);
    expect(result).toEqual(["Action", "Adventure"]);
  });

  it("filters empty values from comma-separated strings", () => {
    const result = parseWikiStringArray("Action,,Adventure,");
    expect(result).toEqual(["Action", "Adventure"]);
  });

  it("trims whitespace", () => {
    const result = parseWikiStringArray("  Action  ,  Adventure  ");
    expect(result).toEqual(["Action", "Adventure"]);
  });

  it("handles single value", () => {
    expect(parseWikiStringArray("Action")).toEqual(["Action"]);
    expect(parseWikiStringArray(["Action"])).toEqual(["Action"]);
  });

  it("handles empty input", () => {
    expect(parseWikiStringArray("")).toEqual([]);
    expect(parseWikiStringArray([])).toEqual([]);
  });
});

describe("parseTS", () => {
  it("parses ISO timestamp", () => {
    const result = parseTS("2023-01-15T00:00:00Z");
    expect(result.year).toBe(2023);
    expect(result.month).toBe(1);
    expect(result.day).toBe(15);
  });

  it("handles multiple dates separated by semicolon (takes first)", () => {
    const result = parseTS("2023-01-15T00:00:00Z;2023-03-20T00:00:00Z");
    expect(result.year).toBe(2023);
    expect(result.month).toBe(1);
    expect(result.day).toBe(15);
  });
});

describe("parseWebsitesGetFirst", () => {
  it("extracts URL from wiki format", () => {
    const result = parseWebsitesGetFirst(
      "[https://www.gamesci.com.cn www.gamesci.com.cn]",
    );
    expect(result).toBe("https://www.gamesci.com.cn");
  });

  it("returns empty string for null", () => {
    expect(parseWebsitesGetFirst(null)).toBe("");
  });

  it("returns empty string for undefined", () => {
    expect(parseWebsitesGetFirst(undefined)).toBe("");
  });

  it("handles plain URL without brackets", () => {
    const result = parseWebsitesGetFirst("https://example.com");
    expect(result).toBe("https://example.com");
  });
});

describe("compileTags", () => {
  function makeGame(
    overrides: Partial<PCGamingWikiGame> = {},
  ): PCGamingWikiGame {
    return {
      PageID: "1",
      PageName: "Test Game",
      "Cover URL": null,
      Released: null,
      Released__precision: null,
      Developers: null,
      Publishers: null,
      Series: null,
      Perspectives: null,
      Genres: null,
      "Art styles": null,
      Themes: null,
      Modes: null,
      Pacing: null,
      ...overrides,
    };
  }

  it("compiles tags from all categorization fields", () => {
    const game = makeGame({
      Genres: "Action,Adventure",
      Perspectives: "First-person",
      Modes: "Singleplayer",
      Themes: "Sci-fi",
      "Art styles": "Stylized",
      Pacing: "Real-time",
    });

    const tags = compileTags(game);
    expect(tags).toContain("Action");
    expect(tags).toContain("Adventure");
    expect(tags).toContain("First-person");
    expect(tags).toContain("Singleplayer");
    expect(tags).toContain("Sci-fi");
    expect(tags).toContain("Stylized");
    expect(tags).toContain("Real-time");
  });

  it("returns empty array when all fields are null", () => {
    const game = makeGame();
    expect(compileTags(game)).toEqual([]);
  });

  it("handles array values", () => {
    const game = makeGame({
      Genres: ["Action", "RPG"],
      Modes: ["Singleplayer", "Multiplayer"],
    });

    const tags = compileTags(game);
    expect(tags).toContain("Action");
    expect(tags).toContain("RPG");
    expect(tags).toContain("Singleplayer");
    expect(tags).toContain("Multiplayer");
  });

  it("skips null fields but processes others", () => {
    const game = makeGame({
      Genres: "Action",
      Themes: null,
      Modes: "Singleplayer",
    });

    const tags = compileTags(game);
    expect(tags).toEqual(["Action", "Singleplayer"]);
  });
});
