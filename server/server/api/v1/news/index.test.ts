import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  newsFetch: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/news", () => ({
  default: { fetch: mocks.newsFetch },
}));

describe("GET /api/v1/news", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.newsFetch.mockResolvedValue([]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ path: "/api/v1/news" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns news articles", async () => {
    const articles = [{ id: "a1", title: "Hello" }];
    mocks.newsFetch.mockResolvedValue(articles);

    const result = await handler(makeEvent({ path: "/api/v1/news" }));

    expect(result).toEqual(articles);
  });

  it("passes limit and skip to the news manager", async () => {
    await handler(makeEvent({ path: "/api/v1/news?limit=10&skip=20" }));

    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10, skip: 20 }),
    );
  });

  it("passes a valid order through", async () => {
    await handler(makeEvent({ path: "/api/v1/news?order=asc" }));

    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: "asc" }),
    );
  });

  it("rejects an invalid order with 400", async () => {
    await expect(
      handler(makeEvent({ path: "/api/v1/news?order=sideways" })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.newsFetch).not.toHaveBeenCalled();
  });

  it("passes the search query through", async () => {
    await handler(makeEvent({ path: "/api/v1/news?search=release" }));

    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ search: "release" }),
    );
  });
});
