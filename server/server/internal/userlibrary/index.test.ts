import { beforeEach, describe, expect, it, vi } from "vitest";
import userLibraryManager from "./index";

const mocks = vi.hoisted(() => {
  const cache = { get: vi.fn(), set: vi.fn() };
  return {
    cache,
    createCache: vi.fn(() => cache),
    collectionFindFirst: vi.fn(),
    collectionFindUnique: vi.fn(),
    collectionFindMany: vi.fn(),
    collectionCreate: vi.fn(),
    collectionDeleteMany: vi.fn(),
    entryUpsert: vi.fn(),
    entryDeleteMany: vi.fn(),
  };
});

vi.mock("../cache", () => ({
  default: { createCache: mocks.createCache },
}));

vi.mock("../db/database", () => ({
  default: {
    collection: {
      findFirst: mocks.collectionFindFirst,
      findUnique: mocks.collectionFindUnique,
      findMany: mocks.collectionFindMany,
      create: mocks.collectionCreate,
      deleteMany: mocks.collectionDeleteMany,
    },
    collectionEntry: {
      upsert: mocks.entryUpsert,
      deleteMany: mocks.entryDeleteMany,
    },
  },
}));

describe("user library manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cache.get.mockResolvedValue(null);
    mocks.cache.set.mockResolvedValue(undefined);
    mocks.collectionFindFirst.mockResolvedValue({ id: "library-1" });
    mocks.collectionFindUnique.mockResolvedValue({
      id: "library-1",
      entries: [],
    });
    mocks.collectionFindMany.mockResolvedValue([]);
    mocks.collectionCreate.mockResolvedValue({ id: "collection-1" });
    mocks.collectionDeleteMany.mockResolvedValue({ count: 1 });
    mocks.entryUpsert.mockResolvedValue({ gameId: "game-1" });
    mocks.entryDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("uses the cached default library ID", async () => {
    mocks.cache.get.mockResolvedValue("cached-library");

    await userLibraryManager.libraryAdd("game-1", "user-1");

    expect(mocks.collectionFindFirst).not.toHaveBeenCalled();
    expect(mocks.entryUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          collectionId_gameId: {
            collectionId: "cached-library",
            gameId: "game-1",
          },
        }),
      }),
    );
  });

  it("finds and caches the default library", async () => {
    await userLibraryManager.libraryAdd("game-1", "user-1");

    expect(mocks.collectionFindFirst).toHaveBeenCalledWith({
      where: { userId: "user-1", isDefault: true },
    });
    expect(mocks.cache.set).toHaveBeenCalledWith("user-1", "library-1");
  });

  it("creates a missing default library", async () => {
    mocks.collectionFindFirst.mockResolvedValue(null);
    mocks.collectionCreate.mockResolvedValue({ id: "new-library" });

    await userLibraryManager.libraryAdd("game-1", "user-1");

    expect(mocks.collectionCreate).toHaveBeenCalledWith({
      data: { name: "Library", userId: "user-1", isDefault: true },
    });
    expect(mocks.cache.set).toHaveBeenCalledWith("user-1", "new-library");
  });

  it("adds and removes games through the default library", async () => {
    mocks.cache.get.mockResolvedValue("library-1");

    await userLibraryManager.libraryAdd("game-1", "user-1");
    await expect(
      userLibraryManager.libraryRemove("game-1", "user-1"),
    ).resolves.toBeUndefined();

    expect(mocks.entryUpsert).toHaveBeenCalledWith({
      where: {
        collectionId_gameId: { collectionId: "library-1", gameId: "game-1" },
        collection: { userId: "user-1" },
      },
      create: { collectionId: "library-1", gameId: "game-1" },
      update: {},
      include: { game: true },
    });
    expect(mocks.entryDeleteMany).toHaveBeenCalledWith({
      where: {
        collectionId: "library-1",
        gameId: "game-1",
        collection: { userId: "user-1" },
      },
    });
  });

  it("fetches the default library with game and playtime filters", async () => {
    mocks.cache.get.mockResolvedValue("library-1");
    const gameFilter = { id: "game-1" };

    await userLibraryManager.fetchLibrary("user-1", gameFilter);

    expect(mocks.collectionFindUnique).toHaveBeenCalledWith({
      where: { id: "library-1" },
      include: {
        entries: {
          where: { game: gameFilter },
          include: {
            game: { include: { playtime: { where: { userId: "user-1" } } } },
          },
        },
      },
    });
  });

  it("rejects when the default library cannot be loaded", async () => {
    mocks.cache.get.mockResolvedValue("library-1");
    mocks.collectionFindUnique.mockResolvedValue(null);

    await expect(userLibraryManager.fetchLibrary("user-1")).rejects.toThrow(
      "Failed to load user library",
    );
  });

  it("excludes the default collection from single and list fetches", async () => {
    mocks.cache.get.mockResolvedValue("library-1");

    await userLibraryManager.fetchCollection("collection-1");
    await userLibraryManager.fetchCollections("user-1");

    expect(mocks.collectionFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "collection-1", isDefault: false },
      }),
    );
    expect(mocks.collectionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1", isDefault: false },
      }),
    );
  });

  it("creates a non-default collection with entries", async () => {
    await userLibraryManager.collectionCreate("Favorites", "user-1");

    expect(mocks.collectionCreate).toHaveBeenCalledWith({
      data: { name: "Favorites", userId: "user-1" },
      include: { entries: { include: { game: true } } },
    });
  });

  it("reports whether collection removal and deletion removed rows", async () => {
    await expect(
      userLibraryManager.collectionRemove("game-1", "collection-1", "user-1"),
    ).resolves.toBe(true);
    await expect(
      userLibraryManager.deleteCollection("collection-1"),
    ).resolves.toBe(true);

    mocks.entryDeleteMany.mockResolvedValue({ count: 0 });
    mocks.collectionDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      userLibraryManager.collectionRemove("game-1", "collection-1", "user-1"),
    ).resolves.toBe(false);
    await expect(
      userLibraryManager.deleteCollection("collection-1"),
    ).resolves.toBe(false);
    expect(mocks.collectionDeleteMany).toHaveBeenCalledWith({
      where: { id: "collection-1", isDefault: false },
    });
  });
});
