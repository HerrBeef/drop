import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  getGameAccessFilter: vi.fn(),
  gameCount: vi.fn(),
  gameFindUnique: vi.fn(),
  gameRatingAggregate: vi.fn(),
  getVersionSize: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameAccessFilter: mocks.getGameAccessFilter,
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      count: mocks.gameCount,
      findUnique: mocks.gameFindUnique,
    },
    gameRating: { aggregate: mocks.gameRatingAggregate },
  },
}));

vi.mock("~/server/internal/gamesize", () => ({
  default: { getVersionSize: mocks.getVersionSize },
}));

const sampleGame = {
  id: "game-1",
  mName: "Test Game",
  versions: [
    {
      versionId: "v1",
      versionIndex: 1,
      setups: [{ platform: "Windows" }],
      launches: [{ platform: "Windows" }, { platform: "Linux" }],
    },
  ],
  publishers: [],
  developers: [],
  tags: [],
  ageRatings: [],
  playtime: [],
};

describe("GET /api/v1/games/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameAccessFilter.mockResolvedValue(undefined);
    mocks.gameFindUnique.mockResolvedValue(structuredClone(sampleGame));
    mocks.gameRatingAggregate.mockResolvedValue({
      _avg: { mReviewRating: 0.8 },
      _sum: { mReviewCount: 100 },
    });
    mocks.getVersionSize.mockResolvedValue({
      downloadSize: 1000,
      installSize: 2000,
    });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the game id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns the game with rating, sizes and platforms", async () => {
    const result = await handler(makeEvent({ params: { id: "game-1" } }));

    expect(result.game.id).toBe("game-1");
    expect(result.game.mName).toBe("Test Game");
    expect(result.rating).toEqual({
      _avg: { mReviewRating: 0.8 },
      _sum: { mReviewCount: 100 },
    });
    expect(result.sizes).toEqual([{ downloadSize: 1000, installSize: 2000 }]);
    expect(result.platforms.sort()).toEqual(["Linux", "Windows"]);
  });

  it("strips versions from the returned game object", async () => {
    const result = await handler(makeEvent({ params: { id: "game-1" } }));
    expect(result.game).not.toHaveProperty("versions");
  });

  it("rejects with 404 when the access filter blocks the game", async () => {
    // Simulates a library/age restriction hiding this game from the user
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(0);

    await expect(
      handler(makeEvent({ params: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    // The heavy fetch should never happen for blocked games
    expect(mocks.gameFindUnique).not.toHaveBeenCalled();
  });

  it("fetches the game when it passes the access filter", async () => {
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(1);

    const result = await handler(makeEvent({ params: { id: "game-1" } }));

    expect(result.game.id).toBe("game-1");
    expect(mocks.gameCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "game-1" }),
      }),
    );
  });

  it("skips the access check entirely when no filter applies", async () => {
    mocks.getGameAccessFilter.mockResolvedValue(undefined);

    await handler(makeEvent({ params: { id: "game-1" } }));

    expect(mocks.gameCount).not.toHaveBeenCalled();
  });

  it("scopes playtime to the requesting user", async () => {
    await handler(makeEvent({ params: { id: "game-1" } }));

    expect(mocks.gameFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          playtime: { where: { userId: "user-1" } },
        }),
      }),
    );
  });
});
