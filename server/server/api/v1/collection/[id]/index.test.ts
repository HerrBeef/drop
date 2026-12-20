import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  getUserIdACL: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
  fetchCollection: vi.fn(),
  deleteCollection: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserACL: mocks.getUserACL,
    getUserIdACL: mocks.getUserIdACL,
  },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameVisibilityFilter: mocks.getGameVisibilityFilter,
}));

vi.mock("~/server/internal/userlibrary", () => ({
  default: {
    fetchCollection: mocks.fetchCollection,
    deleteCollection: mocks.deleteCollection,
  },
}));

describe("GET /api/v1/collection/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameVisibilityFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "col-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the collection for its owner", async () => {
    const collection = { id: "col-1", userId: "user-1", name: "Favorites" };
    mocks.fetchCollection.mockResolvedValue(collection);

    const result = await getHandler(makeEvent({ params: { id: "col-1" } }));

    expect(result).toEqual(collection);
  });

  it("rejects with 404 when the collection does not exist", async () => {
    mocks.fetchCollection.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 403 when the user does not own the collection", async () => {
    mocks.fetchCollection.mockResolvedValue({
      id: "col-1",
      userId: "other-user",
      name: "Someone else's",
    });
    await expect(
      getHandler(makeEvent({ params: { id: "col-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("passes the visibility filter to fetchCollection", async () => {
    const filter = { tags: { none: { id: { in: ["hidden"] } } } };
    mocks.getGameVisibilityFilter.mockResolvedValue(filter);
    mocks.fetchCollection.mockResolvedValue({
      id: "col-1",
      userId: "user-1",
    });

    await getHandler(makeEvent({ params: { id: "col-1" } }));

    expect(mocks.fetchCollection).toHaveBeenCalledWith("col-1", filter);
  });
});

describe("DELETE /api/v1/collection/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "col-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the collection for its owner", async () => {
    mocks.fetchCollection.mockResolvedValue({
      id: "col-1",
      userId: "user-1",
    });
    mocks.deleteCollection.mockResolvedValue(undefined);

    const result = await deleteHandler(makeEvent({ params: { id: "col-1" } }));

    expect(result).toEqual({ success: true });
    expect(mocks.deleteCollection).toHaveBeenCalledWith("col-1");
  });

  it("rejects with 404 when the collection does not exist", async () => {
    mocks.fetchCollection.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.deleteCollection).not.toHaveBeenCalled();
  });

  it("rejects with 403 when the user does not own the collection", async () => {
    mocks.fetchCollection.mockResolvedValue({
      id: "col-1",
      userId: "other-user",
    });
    await expect(
      deleteHandler(makeEvent({ params: { id: "col-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.deleteCollection).not.toHaveBeenCalled();
  });
});
