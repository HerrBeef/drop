import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./tags.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  gameTagFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { gameTag: { findMany: mocks.gameTagFindMany } },
}));

describe("GET /api/v1/store/tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns all tags ordered by name", async () => {
    const tags = [
      { id: "t1", name: "Action" },
      { id: "t2", name: "RPG" },
    ];
    mocks.gameTagFindMany.mockResolvedValue(tags);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(tags);
    expect(mocks.gameTagFindMany).toHaveBeenCalledWith({
      orderBy: { name: "asc" },
    });
  });

  it("returns an empty array when no tags exist", async () => {
    mocks.gameTagFindMany.mockResolvedValue([]);
    expect(await handler(makeEvent({}))).toEqual([]);
  });
});
