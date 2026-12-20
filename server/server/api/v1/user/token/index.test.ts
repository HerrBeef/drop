import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import deleteHandler from "./[id]/index.delete";
import aclsHandler from "./acls.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  aPITokenFindMany: vi.fn(),
  aPITokenCreate: vi.fn(),
  aPITokenDeleteMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
  userACLs: ["read", "store:read", "object:read"],
}));

vi.mock("~/server/internal/acls/descriptions", () => ({
  userACLDescriptions: { read: "Read access", "store:read": "Store access" },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: {
      findMany: mocks.aPITokenFindMany,
      create: mocks.aPITokenCreate,
      deleteMany: mocks.aPITokenDeleteMany,
    },
  },
}));

describe("GET /api/v1/user/token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's tokens without the token secret", async () => {
    const tokens = [{ id: "tok-1", name: "CI" }];
    mocks.aPITokenFindMany.mockResolvedValue(tokens);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(tokens);
    expect(mocks.aPITokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: "user-1" }),
        omit: { token: true },
      }),
    );
  });
});

describe("POST /api/v1/user/token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: ["read"] } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a token with valid ACLs", async () => {
    const token = { id: "tok-1", name: "CI", token: "secret" };
    mocks.aPITokenCreate.mockResolvedValue(token);

    const result = await createHandler(
      makeEvent({ body: { name: "CI", acls: ["read", "store:read"] } }),
    );

    expect(result).toEqual(token);
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "CI",
          userId: "user-1",
          acls: ["read", "store:read"],
        }),
      }),
    );
  });

  it("rejects with 400 for invalid ACLs", async () => {
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: ["bogus:acl"] } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.aPITokenCreate).not.toHaveBeenCalled();
  });

  it("rejects with 400 for an empty ACL list", async () => {
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: [] } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the name is missing", async () => {
    await expect(
      createHandler(makeEvent({ body: { acls: ["read"] } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("DELETE /api/v1/user/token/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "tok-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the user's own token", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 1 });

    await deleteHandler(makeEvent({ params: { id: "tok-1" } }));

    expect(mocks.aPITokenDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "tok-1", userId: "user-1" }),
      }),
    );
  });

  it("rejects with 404 when the token does not exist", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("cannot delete another user's token (scoped by userId)", async () => {
    // deleteMany is scoped to the session userId, so another user's
    // token simply doesn't match and count is 0
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "other-users-token" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.aPITokenDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: "user-1" }),
      }),
    );
  });
});

describe("GET /api/v1/user/token/acls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(aclsHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the available ACL descriptions", async () => {
    const result = await aclsHandler(makeEvent({}));
    expect(result).toHaveProperty("read");
    expect(result).toHaveProperty("store:read");
  });
});
