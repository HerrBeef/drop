import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";

import handler from "./featured.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  gameFindMany: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findMany: mocks.gameFindMany },
  },
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameVisibilityFilter: mocks.getGameVisibilityFilter,
}));

describe("GET /api/v1/store/featured", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGameVisibilityFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.gameFindMany).not.toHaveBeenCalled();
  });

  it("returns featured games for an authenticated user", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    const games = [
      { id: "game-1", mName: "Game One" },
      { id: "game-2", mName: "Game Two" },
    ];
    mocks.gameFindMany.mockResolvedValue(games);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(games);
    expect(mocks.getGameVisibilityFilter).toHaveBeenCalledWith("user-1", false);
    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ featured: true }),
      }),
    );
  });

  it("applies the visibility filter to the query", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    const visibilityFilter = { tags: { none: { id: { in: ["tag-1"] } } } };
    mocks.getGameVisibilityFilter.mockResolvedValue(visibilityFilter);
    mocks.gameFindMany.mockResolvedValue([]);

    await handler(makeEvent({}));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          featured: true,
          tags: { none: { id: { in: ["tag-1"] } } },
        }),
      }),
    );
  });

  it("passes admin flag through to the visibility filter", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "admin-1", admin: true });
    mocks.gameFindMany.mockResolvedValue([]);

    await handler(makeEvent({}));

    expect(mocks.getGameVisibilityFilter).toHaveBeenCalledWith("admin-1", true);
  });

  it("orders by created descending", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.gameFindMany.mockResolvedValue([]);

    await handler(makeEvent({}));

    expect(mocks.gameFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { created: "desc" },
      }),
    );
  });
});
