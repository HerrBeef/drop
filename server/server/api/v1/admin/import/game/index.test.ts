import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";
import searchHandler from "./search.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  fetchUnimportedGames: vi.fn(),
  fetchLibraries: vi.fn(),
  checkUnimportedGamePath: vi.fn(),
  metadataSearch: vi.fn(),
  createGame: vi.fn(),
  createGameWithoutMetadata: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/library", () => ({
  default: {
    fetchUnimportedGames: mocks.fetchUnimportedGames,
    fetchLibraries: mocks.fetchLibraries,
    checkUnimportedGamePath: mocks.checkUnimportedGamePath,
  },
}));

vi.mock("~/server/internal/metadata", () => ({
  default: {
    search: mocks.metadataSearch,
    createGame: mocks.createGame,
    createGameWithoutMetadata: mocks.createGameWithoutMetadata,
  },
}));

describe("admin import game endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  describe("GET /api/v1/admin/import/game", () => {
    it("rejects non-admins with 403", async () => {
      mocks.allowSystemACL.mockResolvedValue(false);
      await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("maps unimported games to their libraries", async () => {
      mocks.fetchUnimportedGames.mockResolvedValue({
        lib1: [{ id: "g1", name: "Game 1" }],
      });
      mocks.fetchLibraries.mockResolvedValue([{ id: "lib1", name: "Main" }]);

      const result = await getHandler(makeEvent({}));

      expect(result.unimportedGames).toEqual([
        {
          game: { id: "g1", name: "Game 1" },
          library: { id: "lib1", name: "Main" },
        },
      ]);
    });
  });

  describe("GET /api/v1/admin/import/game/search", () => {
    it("rejects with 400 when the query is missing", async () => {
      await expect(
        searchHandler(makeEvent({ path: "/search" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when no provider returns results", async () => {
      mocks.metadataSearch.mockResolvedValue([]);
      await expect(
        searchHandler(makeEvent({ path: "/search?q=game" })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("returns metadata search results", async () => {
      const results = [{ id: "m1", name: "Game" }];
      mocks.metadataSearch.mockResolvedValue(results);

      const result = await searchHandler(makeEvent({ path: "/search?q=game" }));

      expect(result).toEqual(results);
      expect(mocks.metadataSearch).toHaveBeenCalledWith("game");
    });
  });

  describe("POST /api/v1/admin/import/game", () => {
    const validBody = {
      library: "lib1",
      path: "/games/game1",
      type: "Game",
    };

    it("rejects with 400 when the body is invalid", async () => {
      await expect(
        postHandler(makeEvent({ body: { library: "lib1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 for an invalid library or path", async () => {
      mocks.checkUnimportedGamePath.mockResolvedValue(false);
      await expect(
        postHandler(makeEvent({ body: validBody })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 on duplicate metadata import", async () => {
      mocks.checkUnimportedGamePath.mockResolvedValue(true);
      mocks.createGameWithoutMetadata.mockResolvedValue(null);

      await expect(
        postHandler(makeEvent({ body: validBody })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("creates a game without metadata and returns the task id", async () => {
      mocks.checkUnimportedGamePath.mockResolvedValue(true);
      mocks.createGameWithoutMetadata.mockResolvedValue("task-1");

      const result = await postHandler(makeEvent({ body: validBody }));

      expect(result).toEqual({ taskId: "task-1" });
      expect(mocks.createGameWithoutMetadata).toHaveBeenCalledWith(
        "lib1",
        "/games/game1",
        "Game",
      );
    });

    it("creates a game with metadata when provided", async () => {
      mocks.checkUnimportedGamePath.mockResolvedValue(true);
      mocks.createGame.mockResolvedValue("task-2");

      const metadata = { id: "m1", sourceId: "s1", name: "Game" };
      const result = await postHandler(
        makeEvent({ body: { ...validBody, metadata } }),
      );

      expect(result).toEqual({ taskId: "task-2" });
      expect(mocks.createGame).toHaveBeenCalledWith(
        metadata,
        "lib1",
        "/games/game1",
        "Game",
      );
    });
  });
});
