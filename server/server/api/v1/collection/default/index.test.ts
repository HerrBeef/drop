import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./entry.post";
import deleteHandler from "./entry.delete";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  getUserIdACL: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
  getGameAccessFilter: vi.fn(),
  fetchLibrary: vi.fn(),
  libraryAdd: vi.fn(),
  libraryRemove: vi.fn(),
  gameCount: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserACL: mocks.getUserACL,
    getUserIdACL: mocks.getUserIdACL,
  },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameVisibilityFilter: mocks.getGameVisibilityFilter,
  getGameAccessFilter: mocks.getGameAccessFilter,
}));

vi.mock("~/server/internal/userlibrary", () => ({
  default: {
    fetchLibrary: mocks.fetchLibrary,
    libraryAdd: mocks.libraryAdd,
    libraryRemove: mocks.libraryRemove,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { game: { count: mocks.gameCount } },
}));

describe("GET /api/v1/collection/default", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameVisibilityFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's default library", async () => {
    const library = { games: [{ id: "game-1" }] };
    mocks.fetchLibrary.mockResolvedValue(library);

    const result = await getHandler(makeEvent({}));

    expect(result).toEqual(library);
    expect(mocks.fetchLibrary).toHaveBeenCalledWith("user-1", undefined);
  });

  it("passes the visibility filter to fetchLibrary", async () => {
    const filter = { tags: { none: { id: { in: ["hidden"] } } } };
    mocks.getGameVisibilityFilter.mockResolvedValue(filter);
    mocks.fetchLibrary.mockResolvedValue({ games: [] });

    await getHandler(makeEvent({}));

    expect(mocks.fetchLibrary).toHaveBeenCalledWith("user-1", filter);
  });
});

describe("POST /api/v1/collection/default/entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameAccessFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      postHandler(makeEvent({ body: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the game id is missing", async () => {
    await expect(postHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("adds the game to the library", async () => {
    mocks.libraryAdd.mockResolvedValue(undefined);

    const result = await postHandler(makeEvent({ body: { id: "game-1" } }));

    expect(result).toEqual({});
    expect(mocks.libraryAdd).toHaveBeenCalledWith("game-1", "user-1");
  });

  it("rejects with 404 when the access filter blocks the game", async () => {
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(0);

    await expect(
      postHandler(makeEvent({ body: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.libraryAdd).not.toHaveBeenCalled();
  });

  it("adds the game when it passes the access filter", async () => {
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(1);
    mocks.libraryAdd.mockResolvedValue(undefined);

    await postHandler(makeEvent({ body: { id: "game-1" } }));

    expect(mocks.libraryAdd).toHaveBeenCalledWith("game-1", "user-1");
  });
});

describe("DELETE /api/v1/collection/default/entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ body: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the game id is missing", async () => {
    await expect(deleteHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("removes the game from the library", async () => {
    mocks.libraryRemove.mockResolvedValue(undefined);

    const result = await deleteHandler(makeEvent({ body: { id: "game-1" } }));

    expect(result).toEqual({});
    expect(mocks.libraryRemove).toHaveBeenCalledWith("game-1", "user-1");
  });
});
