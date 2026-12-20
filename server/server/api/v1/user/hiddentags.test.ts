import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./hiddentags.get";
import putHandler from "./hiddentags.put";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  gameTagFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: {
      findUnique: mocks.userFindUnique,
      update: mocks.userUpdate,
    },
    gameTag: { findMany: mocks.gameTagFindMany },
  },
}));

describe("GET /api/v1/user/hiddentags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's hidden tag ids", async () => {
    mocks.userFindUnique.mockResolvedValue({
      hiddenTags: [{ id: "tag-1" }, { id: "tag-2" }],
    });

    const result = await getHandler(makeEvent({}));

    expect(result).toEqual(["tag-1", "tag-2"]);
    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "user-1" } }),
    );
  });

  it("returns an empty array when the user has no hidden tags", async () => {
    mocks.userFindUnique.mockResolvedValue({ hiddenTags: [] });
    expect(await getHandler(makeEvent({}))).toEqual([]);
  });

  it("returns an empty array when the user is not found", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    expect(await getHandler(makeEvent({}))).toEqual([]);
  });
});

describe("PUT /api/v1/user/hiddentags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      putHandler(makeEvent({ body: { tags: ["tag-1"] } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when tags is not an array", async () => {
    await expect(
      putHandler(makeEvent({ body: { tags: "tag-1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when tags is missing", async () => {
    await expect(putHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("replaces the hidden tags with known ids", async () => {
    // Only tag-1 exists; tag-unknown is filtered out by the findMany
    mocks.gameTagFindMany.mockResolvedValue([{ id: "tag-1" }]);
    mocks.userUpdate.mockResolvedValue({ hiddenTags: [{ id: "tag-1" }] });

    const result = await putHandler(
      makeEvent({ body: { tags: ["tag-1", "tag-unknown"] } }),
    );

    expect(result).toEqual(["tag-1"]);
    expect(mocks.gameTagFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["tag-1", "tag-unknown"] } },
      }),
    );
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-1" },
        data: { hiddenTags: { set: [{ id: "tag-1" }] } },
      }),
    );
  });

  it("clears all hidden tags with an empty array", async () => {
    mocks.gameTagFindMany.mockResolvedValue([]);
    mocks.userUpdate.mockResolvedValue({ hiddenTags: [] });

    const result = await putHandler(makeEvent({ body: { tags: [] } }));

    expect(result).toEqual([]);
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { hiddenTags: { set: [] } },
      }),
    );
  });
});
