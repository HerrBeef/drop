import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameTagFindMany: vi.fn(),
  gameTagCreate: vi.fn(),
  gameTagDeleteMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    gameTag: {
      findMany: mocks.gameTagFindMany,
      create: mocks.gameTagCreate,
      deleteMany: mocks.gameTagDeleteMany,
    },
  },
}));

describe("GET /api/v1/admin/tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns tags ordered by name", async () => {
    const tags = [{ id: "t1", name: "Action" }];
    mocks.gameTagFindMany.mockResolvedValue(tags);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(tags);
    expect(mocks.gameTagFindMany).toHaveBeenCalledWith({
      orderBy: { name: "asc" },
    });
  });
});

describe("POST /api/v1/admin/tags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: { name: "New" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a tag", async () => {
    const tag = { id: "t1", name: "New" };
    mocks.gameTagCreate.mockResolvedValue(tag);

    const result = await createHandler(makeEvent({ body: { name: "New" } }));

    expect(result).toEqual(tag);
    expect(mocks.gameTagCreate).toHaveBeenCalledWith({
      data: { name: "New" },
    });
  });

  it("rejects with 400 when the name is missing", async () => {
    await expect(createHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("DELETE /api/v1/admin/tags/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "t1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the tag", async () => {
    mocks.gameTagDeleteMany.mockResolvedValue({ count: 1 });
    await deleteHandler(makeEvent({ params: { id: "t1" } }));
    expect(mocks.gameTagDeleteMany).toHaveBeenCalledWith({
      where: { id: "t1" },
    });
  });

  it("rejects with 404 when the tag does not exist", async () => {
    mocks.gameTagDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
