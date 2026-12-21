import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  gameTagFindUnique: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { gameTag: { findUnique: mocks.gameTagFindUnique } },
}));

describe("GET /api/v1/tags/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "t1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the tag", async () => {
    const tag = { id: "t1", name: "Action" };
    mocks.gameTagFindUnique.mockResolvedValue(tag);

    const result = await handler(makeEvent({ params: { id: "t1" } }));

    expect(result).toEqual({ tag });
  });

  it("rejects with 404 when the tag does not exist", async () => {
    mocks.gameTagFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
