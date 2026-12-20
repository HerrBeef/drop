import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  userFindMany: vi.fn(),
  userFindUnique: vi.fn(),
  userDelete: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: {
      findMany: mocks.userFindMany,
      findUnique: mocks.userFindUnique,
      delete: mocks.userDelete,
    },
  },
}));

vi.mock("~/server/internal/userstats", () => ({
  default: { deleteUser: mocks.deleteUser },
}));

describe("GET /api/v1/admin/users", () => {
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

  it("returns users excluding the system user", async () => {
    const users = [{ id: "u1", username: "alice", authMecs: [] }];
    mocks.userFindMany.mockResolvedValue(users);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(users);
    expect(mocks.userFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { not: "system" } },
      }),
    );
  });
});

describe("GET /api/v1/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "u1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 for the system user", async () => {
    await expect(
      getHandler(makeEvent({ params: { id: "system" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns the user", async () => {
    const user = { id: "u1", username: "alice" };
    mocks.userFindUnique.mockResolvedValue(user);

    const result = await getHandler(makeEvent({ params: { id: "u1" } }));

    expect(result).toEqual(user);
  });

  it("rejects with 404 when the user does not exist", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("DELETE /api/v1/admin/users/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "u1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 for the system user", async () => {
    await expect(
      deleteHandler(makeEvent({ params: { id: "system" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.userDelete).not.toHaveBeenCalled();
  });

  it("deletes the user and updates stats", async () => {
    mocks.userFindUnique.mockResolvedValue({ id: "u1" });
    mocks.userDelete.mockResolvedValue({ id: "u1" });
    mocks.deleteUser.mockResolvedValue(undefined);

    const result = await deleteHandler(makeEvent({ params: { id: "u1" } }));

    expect(result).toEqual({ success: true });
    expect(mocks.userDelete).toHaveBeenCalledWith({ where: { id: "u1" } });
    expect(mocks.deleteUser).toHaveBeenCalled();
  });

  it("rejects with 404 when the user does not exist", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.userDelete).not.toHaveBeenCalled();
  });
});
