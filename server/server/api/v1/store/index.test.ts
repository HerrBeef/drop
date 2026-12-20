import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";

import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  gameFindMany: vi.fn(),
  gameCount: vi.fn(),
  transaction: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      findMany: mocks.gameFindMany,
      count: mocks.gameCount,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameVisibilityFilter: mocks.getGameVisibilityFilter,
}));

describe("GET /api/v1/store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameVisibilityFilter.mockResolvedValue(undefined);
    mocks.gameFindMany.mockResolvedValue([]);
    mocks.gameCount.mockResolvedValue(0);
    // $transaction receives an array of query results/promises
    mocks.transaction.mockImplementation((queries: unknown[]) =>
      Promise.all(queries),
    );
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ path: "/api/v1/store" })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("returns results and count", async () => {
    const games = [{ id: "game-1" }, { id: "game-2" }];
    mocks.gameFindMany.mockResolvedValue(games);
    mocks.gameCount.mockResolvedValue(42);

    const result = await handler(makeEvent({ path: "/api/v1/store" }));

    expect(result).toEqual({ results: games, count: 42 });
  });

  it("applies skip/take pagination with take capped at 50", async () => {
    await handler(makeEvent({ path: "/api/v1/store?skip=20&take=200" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 50 }),
    );
  });

  it("uses default pagination when params are absent", async () => {
    await handler(makeEvent({ path: "/api/v1/store" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 10 }),
    );
  });

  it("sorts by name when requested", async () => {
    await handler(makeEvent({ path: "/api/v1/store?sort=name&order=asc" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { mName: "asc" } }),
    );
  });

  it("sorts by created for recent", async () => {
    await handler(makeEvent({ path: "/api/v1/store?sort=recent" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { created: "desc" } }),
    );
  });

  it("sorts by release date for newest/default", async () => {
    await handler(makeEvent({ path: "/api/v1/store?sort=newest&order=asc" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { mReleased: "asc" } }),
    );
  });

  it("applies the tag filter", async () => {
    await handler(makeEvent({ path: "/api/v1/store?tags=tag-1,tag-2" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tags: { some: { id: { in: ["tag-1", "tag-2"] } } },
        }),
      }),
    );
  });

  it("applies the visibility filter to both queries", async () => {
    const visibilityFilter = { tags: { none: { id: { in: ["hidden"] } } } };
    mocks.getGameVisibilityFilter.mockResolvedValue(visibilityFilter);

    await handler(makeEvent({ path: "/api/v1/store" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tags: { none: { id: { in: ["hidden"] } } },
        }),
      }),
    );
    expect(mocks.gameCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tags: { none: { id: { in: ["hidden"] } } },
        }),
      }),
    );
  });

  it("only returns Game type entries", async () => {
    await handler(makeEvent({ path: "/api/v1/store" }));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ type: "Game" }),
      }),
    );
  });

  it("rejects an invalid sort value with 400", async () => {
    await expect(
      handler(makeEvent({ path: "/api/v1/store?sort=bogus" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects an invalid order value with 400", async () => {
    await expect(
      handler(makeEvent({ path: "/api/v1/store?order=sideways" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
