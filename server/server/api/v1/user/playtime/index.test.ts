import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  gameFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { game: { findMany: mocks.gameFindMany } },
}));

describe("GET /api/v1/user/playtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);

    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.gameFindMany).not.toHaveBeenCalled();
  });

  it("returns only the requesting user's totals", async () => {
    mocks.gameFindMany.mockResolvedValue([
      {
        id: "g1",
        mName: "Game One",
        mIconObjectId: "icon-1",
        playtime: [{ seconds: 60 }, { seconds: 30 }],
      },
      {
        id: "g2",
        mName: "Game Two",
        mIconObjectId: "icon-2",
        playtime: [{ seconds: 120 }],
      },
    ]);

    const result = await handler(makeEvent({}));

    expect(mocks.getUserIdACL).toHaveBeenCalledWith(expect.anything(), [
      "playtime:read",
    ]);
    expect(mocks.gameFindMany).toHaveBeenCalledWith({
      where: { playtime: { some: { userId: "user-1" } } },
      select: {
        id: true,
        mName: true,
        mIconObjectId: true,
        playtime: {
          where: { userId: "user-1" },
          select: { seconds: true },
        },
      },
    });
    expect(result).toEqual({
      totalSeconds: 210,
      games: [
        {
          id: "g2",
          name: "Game Two",
          iconObjectId: "icon-2",
          seconds: 120,
        },
        {
          id: "g1",
          name: "Game One",
          iconObjectId: "icon-1",
          seconds: 90,
        },
      ],
    });
  });
});
