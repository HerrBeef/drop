import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import deleteHandler from "./entry.delete";
import postHandler from "./entry.post";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  getUserACL: vi.fn(),
  collectionRemove: vi.fn(),
  collectionAdd: vi.fn(),
  gameCount: vi.fn(),
  getGameAccessFilter: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserIdACL: mocks.getUserIdACL,
    getUserACL: mocks.getUserACL,
  },
}));

vi.mock("~/server/internal/userlibrary", () => ({
  default: {
    collectionRemove: mocks.collectionRemove,
    collectionAdd: mocks.collectionAdd,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { game: { count: mocks.gameCount } },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameAccessFilter: mocks.getGameAccessFilter,
}));

describe("DELETE /api/v1/collection/[id]/entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(
        makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the collection id is missing", async () => {
    await expect(
      deleteHandler(makeEvent({ body: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the game id is missing from the body", async () => {
    await expect(
      deleteHandler(makeEvent({ params: { id: "col-1" }, body: {} })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("removes the game from the collection", async () => {
    mocks.collectionRemove.mockResolvedValue(true);

    const result = await deleteHandler(
      makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
    );

    expect(result).toEqual({});
    expect(mocks.collectionRemove).toHaveBeenCalledWith(
      "game-1",
      "col-1",
      "user-1",
    );
  });

  it("rejects with 404 when the collection is not found", async () => {
    mocks.collectionRemove.mockResolvedValue(false);
    await expect(
      deleteHandler(
        makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("POST /api/v1/collection/[id]/entry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    mocks.getGameAccessFilter.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      postHandler(
        makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the collection id is missing", async () => {
    await expect(
      postHandler(makeEvent({ body: { id: "game-1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the game id is missing", async () => {
    await expect(
      postHandler(makeEvent({ params: { id: "col-1" }, body: {} })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("adds the game to the collection", async () => {
    mocks.collectionAdd.mockResolvedValue({ success: true });

    const result = await postHandler(
      makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
    );

    expect(result).toEqual({ success: true });
    expect(mocks.collectionAdd).toHaveBeenCalledWith(
      "game-1",
      "col-1",
      "user-1",
    );
  });

  it("rejects with 404 when the game fails the access filter", async () => {
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(0);

    await expect(
      postHandler(
        makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.collectionAdd).not.toHaveBeenCalled();
  });

  it("allows adding when the game passes the access filter", async () => {
    mocks.getGameAccessFilter.mockResolvedValue({
      library: { allowedGroups: { none: {} } },
    });
    mocks.gameCount.mockResolvedValue(1);
    mocks.collectionAdd.mockResolvedValue({ success: true });

    const result = await postHandler(
      makeEvent({ params: { id: "col-1" }, body: { id: "game-1" } }),
    );

    expect(result).toEqual({ success: true });
    expect(mocks.gameCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "game-1" }),
      }),
    );
  });
});
