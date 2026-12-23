import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listUsers from "~/server/routes/scim/v2/Users/index.get";
import createUser from "~/server/routes/scim/v2/Users/index.post";
import getUser from "~/server/routes/scim/v2/Users/[id]/index.get";
import replaceUser from "~/server/routes/scim/v2/Users/[id]/index.put";
import patchUser from "~/server/routes/scim/v2/Users/[id]/index.patch";
import deleteUser from "~/server/routes/scim/v2/Users/[id]/index.delete";
import listGroups from "~/server/routes/scim/v2/Groups/index.get";
import createGroup from "~/server/routes/scim/v2/Groups/index.post";
import getGroup from "~/server/routes/scim/v2/Groups/[id]/index.get";
import deleteGroup from "~/server/routes/scim/v2/Groups/[id]/index.delete";
import serviceProviderConfig from "~/server/routes/scim/v2/ServiceProviderConfig.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  userFindMany: vi.fn(),
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  userCount: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  userDelete: vi.fn(),
  groupFindMany: vi.fn(),
  groupFindUnique: vi.fn(),
  groupFindFirst: vi.fn(),
  groupCount: vi.fn(),
  groupCreate: vi.fn(),
  groupUpdate: vi.fn(),
  groupDelete: vi.fn(),
  createFromSource: vi.fn(),
  searchSessions: vi.fn(),
  signoutByToken: vi.fn(),
  getExternalUrl: vi.fn(),
  logFromRequest: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: {
      findMany: mocks.userFindMany,
      findFirst: mocks.userFindFirst,
      findUnique: mocks.userFindUnique,
      count: mocks.userCount,
      create: mocks.userCreate,
      update: mocks.userUpdate,
      delete: mocks.userDelete,
    },
    userGroup: {
      findMany: mocks.groupFindMany,
      findUnique: mocks.groupFindUnique,
      findFirst: mocks.groupFindFirst,
      count: mocks.groupCount,
      create: mocks.groupCreate,
      update: mocks.groupUpdate,
      delete: mocks.groupDelete,
    },
  },
}));

vi.mock("~/server/internal/objects", () => ({
  default: { createFromSource: mocks.createFromSource },
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    searchSessions: mocks.searchSessions,
    signoutByToken: mocks.signoutByToken,
  },
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

vi.mock("~/server/internal/audit", () => ({
  default: { logFromRequest: mocks.logFromRequest },
}));

vi.mock("jdenticon", () => ({
  toPng: vi.fn().mockReturnValue(Buffer.from("png")),
}));

const mockUser = {
  id: "user-1",
  username: "alice",
  externalId: "ext-123",
  displayName: "Alice Smith",
  email: "alice@example.com",
  enabled: true,
  admin: false,
  profilePictureObjectId: "pic-1",
  groups: [],
};

const mockGroup = {
  id: "group-1",
  name: "Admins",
  description: "",
  createdAt: new Date(),
  updatedAt: new Date(),
  users: [mockUser],
};

describe("SCIM ServiceProviderConfig", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      serviceProviderConfig(makeEvent({})),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns SCIM-compliant config", async () => {
    const result = await serviceProviderConfig(makeEvent({}));
    expect(result.schemas).toContain(
      "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig",
    );
    expect(result.patch.supported).toBe(true);
    expect(result.filter.supported).toBe(true);
    expect(result.authenticationSchemes[0].type).toBe("oauthbearertoken");
  });
});

describe("SCIM Users - List", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listUsers(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns paginated list of users", async () => {
    mocks.userFindMany.mockResolvedValue([mockUser]);
    mocks.userCount.mockResolvedValue(1);

    const result = await listUsers(makeEvent({}));

    expect(result.schemas).toContain(
      "urn:ietf:params:scim:api:messages:2.0:ListResponse",
    );
    expect(result.totalResults).toBe(1);
    expect(result.Resources).toHaveLength(1);
    expect(result.Resources[0].userName).toBe("alice");
    expect(result.Resources[0].id).toBe("ext-123");
  });

  it("excludes system user", async () => {
    mocks.userFindMany.mockResolvedValue([]);
    mocks.userCount.mockResolvedValue(0);

    await listUsers(makeEvent({}));

    expect(mocks.userFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: "system" } }),
      }),
    );
  });

  it("parses filter for userName", async () => {
    mocks.userFindMany.mockResolvedValue([mockUser]);
    mocks.userCount.mockResolvedValue(1);

    await listUsers(
      makeEvent({ path: '/?filter=userName eq "alice"' }),
    );

    expect(mocks.userFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ username: "alice" }),
      }),
    );
  });
});

describe("SCIM Users - Get", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("returns user by externalId", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);

    const result = await getUser(makeEvent({ params: { id: "ext-123" } }));

    expect(result.userName).toBe("alice");
    expect(mocks.userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ externalId: "ext-123" }, { id: "ext-123" }],
        }),
      }),
    );
  });

  it("returns 404 for unknown user", async () => {
    mocks.userFindFirst.mockResolvedValue(null);

    await expect(
      getUser(makeEvent({ params: { id: "unknown" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("SCIM Users - Create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
    mocks.createFromSource.mockResolvedValue(undefined);
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createUser(
        makeEvent({
          body: {
            schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
            userName: "bob",
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a new user", async () => {
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.userCreate.mockResolvedValue({
      ...mockUser,
      username: "bob",
      externalId: "ext-456",
    });

    const result = await createUser(
      makeEvent({
        body: {
          schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
          userName: "bob",
          externalId: "ext-456",
          displayName: "Bob Jones",
          emails: [{ value: "bob@example.com", primary: true }],
          active: true,
        },
      }),
    );

    expect(result.userName).toBe("bob");
    expect(mocks.userCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          username: "bob",
          externalId: "ext-456",
          displayName: "Bob Jones",
          email: "bob@example.com",
          enabled: true,
        }),
      }),
    );
    expect(mocks.logFromRequest).toHaveBeenCalled();
  });

  it("returns 409 when username already exists", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);

    await expect(
      createUser(
        makeEvent({
          body: {
            schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
            userName: "alice",
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("SCIM Users - Replace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("replaces user attributes", async () => {
    mocks.userFindFirst
      .mockResolvedValueOnce(mockUser) // findDbUser
      .mockResolvedValueOnce(null); // nameTaken check
    mocks.userUpdate.mockResolvedValue({
      ...mockUser,
      displayName: "Alice Updated",
    });
    mocks.searchSessions.mockResolvedValue([]);

    const result = await replaceUser(
      makeEvent({
        params: { id: "ext-123" },
        body: {
          schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
          userName: "alice",
          displayName: "Alice Updated",
          active: true,
        },
      }),
    );

    expect(result.displayName).toBe("Alice Updated");
    expect(mocks.userUpdate).toHaveBeenCalled();
  });

  it("returns 404 for unknown user", async () => {
    mocks.userFindFirst.mockResolvedValue(null);

    await expect(
      replaceUser(
        makeEvent({
          params: { id: "unknown" },
          body: {
            schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
            userName: "alice",
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("SCIM Users - Patch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("patches active status", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);
    mocks.userUpdate.mockResolvedValue({ ...mockUser, enabled: false });
    mocks.searchSessions.mockResolvedValue([
      { token: "session-1" },
    ]);
    mocks.signoutByToken.mockResolvedValue(true);

    await patchUser(
      makeEvent({
        params: { id: "ext-123" },
        body: {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          Operations: [{ op: "replace", path: "active", value: false }],
        },
      }),
    );

    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ enabled: false }),
      }),
    );
    expect(mocks.signoutByToken).toHaveBeenCalledWith("session-1");
  });

  it("patches displayName", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);
    mocks.userUpdate.mockResolvedValue({
      ...mockUser,
      displayName: "New Name",
    });

    await patchUser(
      makeEvent({
        params: { id: "ext-123" },
        body: {
          schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
          Operations: [
            { op: "replace", path: "displayName", value: "New Name" },
          ],
        },
      }),
    );

    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ displayName: "New Name" }),
      }),
    );
  });

  it("returns 400 for unsupported path", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);

    await expect(
      patchUser(
        makeEvent({
          params: { id: "ext-123" },
          body: {
            schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
            Operations: [{ op: "replace", path: "invalidField", value: "x" }],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("SCIM Users - Delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("hard-deletes user and revokes sessions", async () => {
    mocks.userFindFirst.mockResolvedValue(mockUser);
    mocks.userDelete.mockResolvedValue(mockUser);
    mocks.searchSessions.mockResolvedValue([{ token: "session-1" }]);
    mocks.signoutByToken.mockResolvedValue(true);

    await deleteUser(makeEvent({ params: { id: "ext-123" } }));

    expect(mocks.signoutByToken).toHaveBeenCalledWith("session-1");
    expect(mocks.userDelete).toHaveBeenCalledWith({
      where: { id: "user-1" },
    });
    expect(mocks.logFromRequest).toHaveBeenCalled();
  });

  it("returns 404 for unknown user", async () => {
    mocks.userFindFirst.mockResolvedValue(null);

    await expect(
      deleteUser(makeEvent({ params: { id: "unknown" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("SCIM Groups - List", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("returns paginated list of groups", async () => {
    mocks.groupFindMany.mockResolvedValue([mockGroup]);
    mocks.groupCount.mockResolvedValue(1);

    const result = await listGroups(makeEvent({}));

    expect(result.totalResults).toBe(1);
    expect(result.Resources[0].displayName).toBe("Admins");
    expect(result.Resources[0].members).toHaveLength(1);
  });

  it("parses filter for displayName", async () => {
    mocks.groupFindMany.mockResolvedValue([mockGroup]);
    mocks.groupCount.mockResolvedValue(1);

    await listGroups(makeEvent({ path: '/?filter=displayName eq "Admins"' }));

    expect(mocks.groupFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ name: "Admins" }),
      }),
    );
  });
});

describe("SCIM Groups - Get", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("returns group by id", async () => {
    mocks.groupFindUnique.mockResolvedValue(mockGroup);

    const result = await getGroup(makeEvent({ params: { id: "group-1" } }));

    expect(result.displayName).toBe("Admins");
  });

  it("returns 404 for unknown group", async () => {
    mocks.groupFindUnique.mockResolvedValue(null);

    await expect(
      getGroup(makeEvent({ params: { id: "unknown" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("SCIM Groups - Create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("creates a new group", async () => {
    mocks.groupFindUnique.mockResolvedValue(null);
    mocks.userFindMany.mockResolvedValue([{ id: "user-1" }]);
    mocks.groupCreate.mockResolvedValue(mockGroup);

    const result = await createGroup(
      makeEvent({
        body: {
          schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
          displayName: "Admins",
          members: [{ value: "ext-123" }],
        },
      }),
    );

    expect(result.displayName).toBe("Admins");
    expect(mocks.groupCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Admins",
          users: { connect: [{ id: "user-1" }] },
        }),
      }),
    );
  });

  it("returns 409 when group name already exists", async () => {
    mocks.groupFindUnique.mockResolvedValue(mockGroup);

    await expect(
      createGroup(
        makeEvent({
          body: {
            schemas: ["urn:ietf:params:scim:schemas:core:2.0:Group"],
            displayName: "Admins",
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe("SCIM Groups - Delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getExternalUrl.mockReturnValue("https://example.com");
  });

  it("deletes group", async () => {
    mocks.groupFindUnique.mockResolvedValue(mockGroup);
    mocks.groupDelete.mockResolvedValue(mockGroup);

    await deleteGroup(makeEvent({ params: { id: "group-1" } }));

    expect(mocks.groupDelete).toHaveBeenCalledWith({
      where: { id: "group-1" },
    });
    expect(mocks.logFromRequest).toHaveBeenCalled();
  });

  it("returns 404 for unknown group", async () => {
    mocks.groupFindUnique.mockResolvedValue(null);

    await expect(
      deleteGroup(makeEvent({ params: { id: "unknown" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
