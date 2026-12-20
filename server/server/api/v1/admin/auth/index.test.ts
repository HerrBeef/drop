import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";
import listInvites from "./invitation/index.get";
import createInvite from "./invitation/index.post";
import deleteInvite from "./invitation/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  getAuthProviders: vi.fn(),
  invitationFindMany: vi.fn(),
  invitationCreate: vi.fn(),
  invitationDeleteMany: vi.fn(),
  runTaskGroupByName: vi.fn(),
  getExternalUrl: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    invitation: {
      findMany: mocks.invitationFindMany,
      create: mocks.invitationCreate,
      deleteMany: mocks.invitationDeleteMany,
    },
  },
}));

vi.mock("~/server/internal/tasks", () => ({
  default: { runTaskGroupByName: mocks.runTaskGroupByName },
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

// The invitation POST imports SharedRegisterValidator from the signup
// endpoint; provide a real arktype validator without loading that module's
// heavy dependency graph. Use the ~ alias so the mock resolves to the same
// module ID regardless of this test file's location.
vi.mock("~/server/api/v1/auth/signup/simple.post", async () => {
  const { type } = await import("arktype");
  return {
    SharedRegisterValidator: type({
      username: "string >= 5",
      email: "string.email",
    }),
  };
});

describe("GET /api/v1/admin/auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns auth provider configuration", async () => {
    mocks.getAuthProviders.mockReturnValue({
      Simple: true,
      OpenID: { generateConfiguration: () => ({ issuer: "https://idp" }) },
    });

    const result = await handler(makeEvent({}));

    expect(result.Simple).toBe(true);
    expect(result.OpenID).toEqual({ issuer: "https://idp" });
  });

  it("returns false/undefined for disabled providers", async () => {
    mocks.getAuthProviders.mockReturnValue({
      Simple: false,
      OpenID: undefined,
    });

    const result = await handler(makeEvent({}));

    expect(result.Simple).toBe(false);
    expect(result.OpenID).toBeUndefined();
  });
});

describe("GET /api/v1/admin/auth/invitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://games.example.com");
    mocks.runTaskGroupByName.mockResolvedValue("task-1");
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listInvites(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns invitations with invite URLs", async () => {
    mocks.invitationFindMany.mockResolvedValue([
      { id: "inv-1", isAdmin: false },
    ]);

    const result = await listInvites(makeEvent({}));

    expect(result).toEqual([
      {
        id: "inv-1",
        isAdmin: false,
        inviteUrl: "https://games.example.com/auth/register?id=inv-1",
      },
    ]);
    expect(mocks.runTaskGroupByName).toHaveBeenCalledWith(
      "cleanup:invitations",
    );
  });
});

describe("POST /api/v1/admin/auth/invitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://games.example.com");
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createInvite(makeEvent({ body: { expires: "2027-01-01" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates an invitation with an invite URL", async () => {
    mocks.invitationCreate.mockResolvedValue({
      id: "inv-1",
      expires: "2027-01-01",
      isAdmin: false,
    });

    const result = await createInvite(
      makeEvent({ body: { expires: "2027-01-01" } }),
    );

    expect(result.inviteUrl).toBe(
      "https://games.example.com/auth/register?id=inv-1",
    );
  });

  it("rejects with 400 when expires is missing", async () => {
    await expect(createInvite(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 for an invalid email", async () => {
    await expect(
      createInvite(
        makeEvent({ body: { expires: "2027-01-01", email: "not-an-email" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("DELETE /api/v1/admin/auth/invitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteInvite(makeEvent({ body: { id: "inv-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the invitation", async () => {
    mocks.invitationDeleteMany.mockResolvedValue({ count: 1 });

    const result = await deleteInvite(makeEvent({ body: { id: "inv-1" } }));

    expect(result).toEqual({});
    expect(mocks.invitationDeleteMany).toHaveBeenCalledWith({
      where: { id: "inv-1" },
    });
  });

  it("rejects with 404 when the invitation does not exist", async () => {
    mocks.invitationDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteInvite(makeEvent({ body: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteInvite(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
