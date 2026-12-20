import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  newsFetch: vi.fn(),
  fetchById: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/news", () => ({
  default: {
    fetch: mocks.newsFetch,
    fetchById: mocks.fetchById,
    delete: mocks.delete,
  },
}));

describe("GET /api/v1/admin/news", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.newsFetch.mockResolvedValue([]);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      listHandler(makeEvent({ path: "/api/v1/admin/news" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns news articles", async () => {
    const articles = [{ id: "a1", title: "Hello" }];
    mocks.newsFetch.mockResolvedValue(articles);

    const result = await listHandler(makeEvent({ path: "/api/v1/admin/news" }));

    expect(result).toEqual(articles);
  });

  it("passes limit/skip/search through", async () => {
    await listHandler(
      makeEvent({ path: "/api/v1/admin/news?limit=5&skip=10&search=x" }),
    );

    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5, skip: 10, search: "x" }),
    );
  });

  it("rejects an invalid order with 400", async () => {
    await expect(
      listHandler(makeEvent({ path: "/api/v1/admin/news?order=bad" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("GET /api/v1/admin/news/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "a1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the article", async () => {
    const article = { id: "a1", title: "Hello" };
    mocks.fetchById.mockResolvedValue(article);

    const result = await getHandler(makeEvent({ params: { id: "a1" } }));

    expect(result).toEqual(article);
  });

  it("rejects with 404 when not found", async () => {
    mocks.fetchById.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("DELETE /api/v1/admin/news/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "a1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the article", async () => {
    mocks.delete.mockResolvedValue(undefined);

    const result = await deleteHandler(makeEvent({ params: { id: "a1" } }));

    expect(result).toEqual({ success: true });
    expect(mocks.delete).toHaveBeenCalledWith("a1");
  });
});
