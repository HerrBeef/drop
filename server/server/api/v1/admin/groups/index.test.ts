import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  userGroupFindMany: vi.fn(),
  userGroupFindUnique: vi.fn(),
  userGroupCreate: vi.fn(),
  userGroupDelete: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    userGroup: {
      findMany: mocks.userGroupFindMany,
      findUnique: mocks.userGroupFindUnique,
      create: mocks.userGroupCreate,
      delete: mocks.userGroupDelete,
    },
  },
}));

describe("GET /api/v1/admin/groups", () => {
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

  it("returns groups ordered by name with counts", async () => {
    const groups = [{ id: "g1", name: "Admins", _count: { users: 2 } }];
    mocks.userGroupFindMany.mockResolvedValue(groups);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(groups);
    expect(mocks.userGroupFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { name: "asc" } }),
    );
  });
});

describe("POST /api/v1/admin/groups", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: { name: "New Group" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a group", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    const group = { id: "g1", name: "New Group", description: "" };
    mocks.userGroupCreate.mockResolvedValue(group);

    const result = await createHandler(
      makeEvent({ body: { name: "New Group" } }),
    );

    expect(result).toEqual(group);
  });

  it("rejects with 400 when the name already exists", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1", name: "Dup" });
    await expect(
      createHandler(makeEvent({ body: { name: "Dup" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.userGroupCreate).not.toHaveBeenCalled();
  });

  it("rejects with 400 when the name is too short", async () => {
    await expect(
      createHandler(makeEvent({ body: { name: "a" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the name is missing", async () => {
    await expect(createHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});

describe("GET /api/v1/admin/groups/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns the group with members and ratings", async () => {
    const group = {
      id: "g1",
      name: "Admins",
      users: [{ id: "u1", username: "alice", displayName: "Alice" }],
      bannedAgeRatings: [],
    };
    mocks.userGroupFindUnique.mockResolvedValue(group);

    const result = await getHandler(makeEvent({ params: { id: "g1" } }));

    expect(result).toEqual(group);
  });

  it("rejects with 404 when the group does not exist", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("DELETE /api/v1/admin/groups/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the group", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1" });
    mocks.userGroupDelete.mockResolvedValue({ id: "g1" });

    const result = await deleteHandler(makeEvent({ params: { id: "g1" } }));

    expect(result).toEqual({ success: true });
    expect(mocks.userGroupDelete).toHaveBeenCalledWith({
      where: { id: "g1" },
    });
  });

  it("rejects with 404 when the group does not exist", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.userGroupDelete).not.toHaveBeenCalled();
  });
});
