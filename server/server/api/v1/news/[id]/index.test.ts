import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  fetchById: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/news", () => ({
  default: { fetchById: mocks.fetchById },
}));

describe("GET /api/v1/news/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "a1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the news article", async () => {
    const article = { id: "a1", title: "Release" };
    mocks.fetchById.mockResolvedValue(article);

    const result = await handler(makeEvent({ params: { id: "a1" } }));

    expect(result).toEqual(article);
    expect(mocks.fetchById).toHaveBeenCalledWith("a1");
  });

  it("rejects with 404 when the article does not exist", async () => {
    mocks.fetchById.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
