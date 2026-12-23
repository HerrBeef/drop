import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { game: { findMany: mocks.gameFindMany } },
}));

describe("GET /api/v1/admin/playtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects users without playtime read access", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);

    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.gameFindMany).not.toHaveBeenCalled();
  });

  it("returns total and per-player seconds for each game", async () => {
    mocks.gameFindMany.mockResolvedValue([
      {
        id: "g1",
        mName: "Game One",
        mIconObjectId: "icon-1",
        playtime: [
          {
            seconds: 30,
            user: {
              id: "user-2",
              username: "second",
              displayName: "Second Player",
            },
          },
          {
            seconds: 60,
            user: {
              id: "user-1",
              username: "first",
              displayName: "First Player",
            },
          },
        ],
      },
      {
        id: "g2",
        mName: "Game Two",
        mIconObjectId: "icon-2",
        playtime: [],
      },
    ]);

    const result = await handler(makeEvent({}));

    expect(mocks.allowSystemACL).toHaveBeenCalledWith(expect.anything(), [
      "playtime:read",
    ]);
    expect(result).toEqual([
      {
        id: "g1",
        name: "Game One",
        iconObjectId: "icon-1",
        totalSeconds: 90,
        players: [
          {
            id: "user-1",
            username: "first",
            displayName: "First Player",
            seconds: 60,
          },
          {
            id: "user-2",
            username: "second",
            displayName: "Second Player",
            seconds: 30,
          },
        ],
      },
      {
        id: "g2",
        name: "Game Two",
        iconObjectId: "icon-2",
        totalSeconds: 0,
        players: [],
      },
    ]);
  });
});
