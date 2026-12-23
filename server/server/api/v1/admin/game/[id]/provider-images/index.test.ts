import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import { MetadataSource } from "~/prisma/client/enums";

import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindUnique: vi.fn(),
  gameUpdateManyAndReturn: vi.fn(),
  getProvider: vi.fn(),
  fetchImages: vi.fn(),
  search: vi.fn(),
  createObject: vi.fn(),
  pullObjects: vi.fn(),
  dumpObjects: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      findUnique: mocks.gameFindUnique,
      updateManyAndReturn: mocks.gameUpdateManyAndReturn,
    },
  },
}));

vi.mock("~/server/internal/metadata", () => ({
  default: {
    getProvider: mocks.getProvider,
  },
}));

vi.mock("~/server/internal/objects/transactional", () => ({
  ObjectTransactionalHandler: class {
    new() {
      return [mocks.createObject, mocks.pullObjects, mocks.dumpObjects];
    }
  },
}));

const mockGame = {
  id: "game-1",
  mName: "Test Game",
  metadataSource: MetadataSource.SteamGridDB,
  metadataId: "sgdb-123",
};

const mockProvider = {
  fetchImages: mocks.fetchImages,
  search: mocks.search,
};

describe("GET /api/v1/admin/game/[id]/provider-images", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.gameFindUnique.mockResolvedValue(mockGame);
    mocks.getProvider.mockReturnValue(mockProvider);
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns 400 when game ID is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns 404 when game not found", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nonexistent" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns images from the game's metadata source", async () => {
    const mockImages = [
      {
        url: "https://example.com/cover.png",
        type: "cover",
        source: MetadataSource.SteamGridDB,
      },
    ];
    mocks.fetchImages.mockResolvedValue(mockImages);

    const result = await getHandler(makeEvent({ params: { id: "game-1" } }));

    expect(result.images).toEqual(mockImages);
    expect(result.source).toBe(MetadataSource.SteamGridDB);
    expect(mocks.fetchImages).toHaveBeenCalledWith({
      id: "sgdb-123",
      name: "Test Game",
    });
  });

  it("returns empty array when provider has no fetchImages", async () => {
    mocks.getProvider.mockReturnValue({ search: mocks.search });

    const result = await getHandler(makeEvent({ params: { id: "game-1" } }));

    expect(result.images).toEqual([]);
  });

  it("returns 400 when provider is not enabled", async () => {
    mocks.getProvider.mockReturnValue(undefined);

    await expect(
      getHandler(makeEvent({ params: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 400 for manual source", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      ...mockGame,
      metadataSource: MetadataSource.Manual,
    });

    await expect(
      getHandler(makeEvent({ params: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("searches by name when source differs from game's source", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      ...mockGame,
      metadataSource: MetadataSource.Steam,
    });
    mocks.search.mockResolvedValue([{ id: "sgdb-456", name: "Test Game" }]);
    mocks.fetchImages.mockResolvedValue([]);

    await getHandler(
      makeEvent({
        params: { id: "game-1" },
        path: "/?source=SteamGridDB",
      }),
    );

    expect(mocks.search).toHaveBeenCalledWith("Test Game");
    expect(mocks.fetchImages).toHaveBeenCalledWith({
      id: "sgdb-456",
      name: "Test Game",
    });
  });

  it("returns empty when search finds no matches on different source", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      ...mockGame,
      metadataSource: MetadataSource.Steam,
    });
    mocks.search.mockResolvedValue([]);

    const result = await getHandler(
      makeEvent({
        params: { id: "game-1" },
        path: "/?source=SteamGridDB",
      }),
    );

    expect(result.images).toEqual([]);
    expect(mocks.fetchImages).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/admin/game/[id]/provider-images", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.gameFindUnique.mockResolvedValue({ id: "game-1" });
    mocks.createObject.mockReturnValue("obj-123");
    mocks.pullObjects.mockResolvedValue(undefined);
    mocks.gameUpdateManyAndReturn.mockResolvedValue([
      { id: "game-1", mImageLibraryObjectIds: ["obj-123"] },
    ]);
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      postHandler(
        makeEvent({
          params: { id: "game-1" },
          body: { url: "https://example.com/img.png", type: "cover" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns 400 when game ID is missing", async () => {
    await expect(
      postHandler(
        makeEvent({
          body: { url: "https://example.com/img.png", type: "cover" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 404 when game not found", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      postHandler(
        makeEvent({
          params: { id: "nonexistent" },
          body: { url: "https://example.com/img.png", type: "cover" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("imports image and adds to game library", async () => {
    const result = await postHandler(
      makeEvent({
        params: { id: "game-1" },
        body: { url: "https://example.com/img.png", type: "cover" },
      }),
    );

    expect(mocks.createObject).toHaveBeenCalledWith(
      "https://example.com/img.png",
    );
    expect(mocks.pullObjects).toHaveBeenCalled();
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith({
      where: { id: "game-1" },
      data: {
        mImageLibraryObjectIds: { push: "obj-123" },
      },
    });
    expect(result).toEqual({
      id: "game-1",
      mImageLibraryObjectIds: ["obj-123"],
    });
  });

  it("dumps objects on error", async () => {
    mocks.pullObjects.mockRejectedValue(new Error("Fetch failed"));

    await expect(
      postHandler(
        makeEvent({
          params: { id: "game-1" },
          body: { url: "https://example.com/img.png", type: "cover" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 500 });

    expect(mocks.dumpObjects).toHaveBeenCalled();
  });
});
