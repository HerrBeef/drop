import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import deleteHandler from "./index.delete";
import patchHandler from "./index.patch";
import tagsHandler from "./tags.patch";
import ageRatingsHandler from "./age-ratings.patch";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindUnique: vi.fn(),
  gameUpdateManyAndReturn: vi.fn(),
  gameUpdate: vi.fn(),
  gameAgeRatingDeleteMany: vi.fn(),
  gameAgeRatingCreateMany: vi.fn(),
  gameAgeRatingFindMany: vi.fn(),
  transaction: vi.fn(),
  deleteGame: vi.fn(),
  fetchUnimportedGameVersions: vi.fn(),
  getVersionSize: vi.fn(),
  getVersionDiskSize: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      findUnique: mocks.gameFindUnique,
      updateManyAndReturn: mocks.gameUpdateManyAndReturn,
      update: mocks.gameUpdate,
    },
    gameAgeRating: {
      deleteMany: mocks.gameAgeRatingDeleteMany,
      createMany: mocks.gameAgeRatingCreateMany,
      findMany: mocks.gameAgeRatingFindMany,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("~/server/internal/library", () => ({
  default: {
    deleteGame: mocks.deleteGame,
    fetchUnimportedGameVersions: mocks.fetchUnimportedGameVersions,
  },
}));

vi.mock("~/server/internal/gamesize", () => ({
  default: {
    getVersionSize: mocks.getVersionSize,
    getVersionDiskSize: mocks.getVersionDiskSize,
  },
}));

describe("GET /api/v1/admin/game/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getVersionSize.mockResolvedValue({ downloadSize: 1, installSize: 2 });
    mocks.getVersionDiskSize.mockResolvedValue(3);
    mocks.fetchUnimportedGameVersions.mockResolvedValue([]);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns the game with version sizes and unimported versions", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      id: "g1",
      libraryId: "lib-1",
      libraryPath: "game",
      versions: [{ versionId: "v1", versionIndex: 0 }],
      tags: [],
      ageRatings: [],
    });

    const result = await getHandler(makeEvent({ params: { id: "g1" } }));

    expect(result.game.id).toBe("g1");
    expect(result.game.versions[0]).toMatchObject({
      versionId: "v1",
      clientSize: { downloadSize: 1, installSize: 2 },
      diskSize: 3,
    });
    expect(result.unimportedVersions).toEqual([]);
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 404 when the game has no library", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      id: "g1",
      libraryId: null,
      versions: [],
    });
    await expect(
      getHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("DELETE /api/v1/admin/game/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the game via the library manager", async () => {
    mocks.deleteGame.mockResolvedValue(undefined);

    const result = await deleteHandler(makeEvent({ params: { id: "g1" } }));

    expect(result).toEqual({});
    expect(mocks.deleteGame).toHaveBeenCalledWith("g1");
  });
});

describe("PATCH /api/v1/admin/game/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      patchHandler(makeEvent({ params: { id: "g1" }, body: { mName: "New" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("updates the game with the provided fields", async () => {
    mocks.gameUpdateManyAndReturn.mockResolvedValue([
      { id: "g1", mName: "New Name" },
    ]);

    const result = await patchHandler(
      makeEvent({ params: { id: "g1" }, body: { mName: "New Name" } }),
    );

    expect(result).toEqual({ id: "g1", mName: "New Name" });
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: { mName: "New Name" },
      }),
    );
  });

  it("strips the id field from the update data", async () => {
    mocks.gameUpdateManyAndReturn.mockResolvedValue([{ id: "g1" }]);

    await patchHandler(
      makeEvent({ params: { id: "g1" }, body: { id: "evil", mName: "X" } }),
    );

    const data = mocks.gameUpdateManyAndReturn.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("id");
    expect(data).toHaveProperty("mName", "X");
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameUpdateManyAndReturn.mockResolvedValue([]);
    await expect(
      patchHandler(makeEvent({ params: { id: "nope" }, body: { mName: "X" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("PATCH /api/v1/admin/game/[id]/tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      tagsHandler(makeEvent({ params: { id: "g1" }, body: { tags: [] } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("connects new tags and disconnects removed ones", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      id: "g1",
      tags: [{ id: "t1" }, { id: "t2" }],
    });
    mocks.gameUpdate.mockResolvedValue({});

    await tagsHandler(
      makeEvent({ params: { id: "g1" }, body: { tags: ["t2", "t3"] } }),
    );

    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: {
          tags: {
            connect: [{ id: "t3" }],
            disconnect: [{ id: "t1" }],
          },
        },
      }),
    );
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      tagsHandler(makeEvent({ params: { id: "nope" }, body: { tags: [] } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 when tags is not an array", async () => {
    await expect(
      tagsHandler(makeEvent({ params: { id: "g1" }, body: { tags: "t1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("PATCH /api/v1/admin/game/[id]/age-ratings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.transaction.mockImplementation((queries: unknown[]) =>
      Promise.all(queries),
    );
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      ageRatingsHandler(
        makeEvent({ params: { id: "g1" }, body: { ageRatings: [] } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("replaces age ratings in a transaction", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.gameAgeRatingDeleteMany.mockResolvedValue({ count: 1 });
    mocks.gameAgeRatingCreateMany.mockResolvedValue({ count: 1 });
    mocks.gameAgeRatingFindMany.mockResolvedValue([
      { gameId: "g1", organization: "ESRB", rating: "E" },
    ]);

    const result = await ageRatingsHandler(
      makeEvent({
        params: { id: "g1" },
        body: { ageRatings: [{ organization: "ESRB", rating: "E" }] },
      }),
    );

    expect(result).toEqual([
      { gameId: "g1", organization: "ESRB", rating: "E" },
    ]);
    expect(mocks.gameAgeRatingDeleteMany).toHaveBeenCalledWith({
      where: { gameId: "g1" },
    });
    expect(mocks.gameAgeRatingCreateMany).toHaveBeenCalledWith({
      data: [{ gameId: "g1", organization: "ESRB", rating: "E" }],
    });
  });

  it("rejects with 400 for an invalid organization", async () => {
    await expect(
      ageRatingsHandler(
        makeEvent({
          params: { id: "g1" },
          body: { ageRatings: [{ organization: "bogus", rating: "E" }] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an invalid rating value", async () => {
    await expect(
      ageRatingsHandler(
        makeEvent({
          params: { id: "g1" },
          body: {
            ageRatings: [{ organization: "ESRB", rating: "NOT_A_RATING" }],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      ageRatingsHandler(
        makeEvent({
          params: { id: "nope" },
          body: { ageRatings: [{ organization: "ESRB", rating: "E" }] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
