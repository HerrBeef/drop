import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  getUserIdACL: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
  fetchCollections: vi.fn(),
  collectionCreate: vi.fn(),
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
    fetchCollections: mocks.fetchCollections,
    collectionCreate: mocks.collectionCreate,
  },
}));

describe("GET /api/v1/collection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGameVisibilityFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.fetchCollections).not.toHaveBeenCalled();
  });

  it("returns the user's collections", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    const collections = [{ id: "col-1", name: "Favorites" }];
    mocks.fetchCollections.mockResolvedValue(collections);

    const result = await getHandler(makeEvent({}));

    expect(result).toEqual(collections);
    expect(mocks.fetchCollections).toHaveBeenCalledWith("user-1", undefined);
  });

  it("passes the visibility filter to fetchCollections", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    const filter = { tags: { none: { id: { in: ["hidden"] } } } };
    mocks.getGameVisibilityFilter.mockResolvedValue(filter);
    mocks.fetchCollections.mockResolvedValue([]);

    await getHandler(makeEvent({}));

    expect(mocks.fetchCollections).toHaveBeenCalledWith("user-1", filter);
  });
});

describe("POST /api/v1/collection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      postHandler(makeEvent({ body: { name: "New" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.collectionCreate).not.toHaveBeenCalled();
  });

  it("creates a collection with the given name", async () => {
    mocks.getUserIdACL.mockResolvedValue("user-1");
    const created = { id: "col-1", name: "Favorites" };
    mocks.collectionCreate.mockResolvedValue(created);

    const result = await postHandler(
      makeEvent({ body: { name: "Favorites" } }),
    );

    expect(result).toEqual(created);
    expect(mocks.collectionCreate).toHaveBeenCalledWith("Favorites", "user-1");
  });

  it("rejects with 400 when the name is missing", async () => {
    mocks.getUserIdACL.mockResolvedValue("user-1");
    await expect(postHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mocks.collectionCreate).not.toHaveBeenCalled();
  });

  it("rejects with 400 when the name is not a string", async () => {
    mocks.getUserIdACL.mockResolvedValue("user-1");
    await expect(
      postHandler(makeEvent({ body: { name: 123 } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
