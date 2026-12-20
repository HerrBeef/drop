import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import deleteHandler from "./[id]/index.delete";
import aclsHandler from "./acls.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  aPITokenFindMany: vi.fn(),
  aPITokenCreate: vi.fn(),
  aPITokenDeleteMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
  systemACLs: ["task:read", "user:read"],
}));

vi.mock("~/server/internal/acls/descriptions", () => ({
  systemACLDescriptions: {
    "task:read": "Read tasks",
    "user:read": "Read users",
  },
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

describe("GET /api/v1/admin/token", () => {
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

  it("returns system tokens without the secret", async () => {
    const tokens = [{ id: "tok-1", name: "CI" }];
    mocks.aPITokenFindMany.mockResolvedValue(tokens);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(tokens);
    expect(mocks.aPITokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ mode: "System" }),
        omit: { token: true },
      }),
    );
  });
});

describe("POST /api/v1/admin/token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: ["task:read"] } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a system token with valid ACLs", async () => {
    const token = { id: "tok-1", name: "CI", token: "secret" };
    mocks.aPITokenCreate.mockResolvedValue(token);

    const result = await createHandler(
      makeEvent({ body: { name: "CI", acls: ["task:read"] } }),
    );

    expect(result).toEqual(token);
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "CI",
          acls: ["task:read"],
          mode: "System",
        }),
      }),
    );
  });

  it("rejects with 400 for invalid ACLs", async () => {
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: ["bogus"] } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.aPITokenCreate).not.toHaveBeenCalled();
  });

  it("rejects with 400 for an empty ACL list", async () => {
    await expect(
      createHandler(makeEvent({ body: { name: "CI", acls: [] } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("DELETE /api/v1/admin/token/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "tok-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the token", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 1 });
    await deleteHandler(makeEvent({ params: { id: "tok-1" } }));
    expect(mocks.aPITokenDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: "tok-1", mode: "System" }),
      }),
    );
  });

  it("rejects with 404 when the token does not exist", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("GET /api/v1/admin/token/acls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(aclsHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns system ACL descriptions", async () => {
    const result = await aclsHandler(makeEvent({}));
    expect(result).toHaveProperty("task:read");
  });
});
