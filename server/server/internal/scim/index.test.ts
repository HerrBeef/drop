import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthMec } from "~/prisma/client/enums";
import { ScimError, ScimManager } from "./index";
import { SCIM_SCHEMAS } from "./types";

const mocks = vi.hoisted(() => ({
  userFindMany: vi.fn(),
  userFindFirst: vi.fn(),
  userCount: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  userDelete: vi.fn(),
  groupFindMany: vi.fn(),
  groupFindFirst: vi.fn(),
  groupFindUnique: vi.fn(),
  groupCount: vi.fn(),
  groupCreate: vi.fn(),
  groupUpdate: vi.fn(),
  groupDelete: vi.fn(),
  createFromSource: vi.fn(),
  searchSessions: vi.fn(),
  signoutByToken: vi.fn(),
  getExternalUrl: vi.fn(),
  toPng: vi.fn(),
  info: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: {
      findMany: mocks.userFindMany,
      findFirst: mocks.userFindFirst,
      count: mocks.userCount,
      create: mocks.userCreate,
      update: mocks.userUpdate,
      delete: mocks.userDelete,
    },
    userGroup: {
      findMany: mocks.groupFindMany,
      findFirst: mocks.groupFindFirst,
      findUnique: mocks.groupFindUnique,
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

vi.mock("~/server/internal/logging", () => ({
  logger: { info: mocks.info },
}));

vi.mock("jdenticon", () => ({ toPng: mocks.toPng }));

function dbUser(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    externalId: "external-1",
    username: "alice",
    displayName: "Alice",
    email: "alice@example.test",
    enabled: true,
    groups: [{ id: "group-1", name: "Players" }],
    ...overrides,
  };
}

function dbGroup(overrides: Record<string, unknown> = {}) {
  return {
    id: "group-1",
    name: "Players",
    users: [
      dbUser(),
      dbUser({ id: "system", externalId: null, username: "system" }),
    ],
    ...overrides,
  };
}

describe("ScimManager", () => {
  let manager: ScimManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ScimManager();
    mocks.getExternalUrl.mockReturnValue("https://drop.example.test");
    mocks.userFindMany.mockResolvedValue([]);
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.userCount.mockResolvedValue(0);
    mocks.userCreate.mockImplementation(async ({ data }) =>
      dbUser({ ...data, groups: [] }),
    );
    mocks.userUpdate.mockImplementation(async ({ data }) =>
      dbUser({ ...data, groups: [] }),
    );
    mocks.userDelete.mockResolvedValue({});
    mocks.groupFindMany.mockResolvedValue([]);
    mocks.groupFindFirst.mockResolvedValue(null);
    mocks.groupFindUnique.mockResolvedValue(null);
    mocks.groupCount.mockResolvedValue(0);
    mocks.groupCreate.mockImplementation(async ({ data }) =>
      dbGroup({ name: data.name, users: [] }),
    );
    mocks.groupUpdate.mockImplementation(async ({ data }) =>
      dbGroup({ name: data.name, users: [] }),
    );
    mocks.groupDelete.mockResolvedValue({});
    mocks.createFromSource.mockResolvedValue(undefined);
    mocks.searchSessions.mockResolvedValue([]);
    mocks.signoutByToken.mockResolvedValue(undefined);
    mocks.toPng.mockReturnValue(Buffer.from("png"));
  });

  it("maps database users to SCIM users", () => {
    const result = manager.toScimUser(dbUser() as never);

    expect(result).toEqual({
      schemas: [SCIM_SCHEMAS.User],
      id: "external-1",
      externalId: "external-1",
      userName: "alice",
      displayName: "Alice",
      name: { formatted: "Alice" },
      emails: [{ value: "alice@example.test", primary: true }],
      active: true,
      groups: [
        {
          value: "group-1",
          display: "Players",
          $ref: "https://drop.example.test/scim/v2/Groups/group-1",
        },
      ],
      meta: {
        resourceType: "User",
        location: "https://drop.example.test/scim/v2/Users/external-1",
      },
    });
  });

  it("uses the database ID and empty email list when optional fields are absent", () => {
    const result = manager.toScimUser(
      dbUser({ externalId: null, email: "" }) as never,
    );

    expect(result.id).toBe("user-1");
    expect(result.externalId).toBeUndefined();
    expect(result.emails).toEqual([]);
  });

  it("maps groups and excludes the system user from members", () => {
    const result = manager.toScimGroup(dbGroup() as never);

    expect(result.schemas).toEqual([SCIM_SCHEMAS.Group]);
    expect(result.displayName).toBe("Players");
    expect(result.members).toEqual([
      {
        value: "external-1",
        display: "alice",
        $ref: "https://drop.example.test/scim/v2/Users/external-1",
      },
    ]);
  });

  it("lists users with filtering, pagination limits, and totals", async () => {
    mocks.userFindMany.mockResolvedValue([dbUser()]);
    mocks.userCount.mockResolvedValue(1);

    const result = await manager.listUsers({
      filter: 'userName eq "alice"',
      startIndex: 0,
      count: 500,
    });

    expect(mocks.userFindMany).toHaveBeenCalledWith({
      where: { username: "alice", id: { not: "system" } },
      include: { groups: true },
      orderBy: { username: "asc" },
      skip: 0,
      take: 100,
    });
    expect(mocks.userCount).toHaveBeenCalledWith({
      where: { username: "alice", id: { not: "system" } },
    });
    expect(result).toMatchObject({
      schemas: [SCIM_SCHEMAS.ListResponse],
      totalResults: 1,
      itemsPerPage: 1,
      startIndex: 1,
    });
    expect(result.Resources[0].userName).toBe("alice");
  });

  it("ignores unsupported user filters and supports externalId filters", async () => {
    await manager.listUsers({ filter: "unsupported" });
    expect(mocks.userFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { id: { not: "system" } } }),
    );

    await manager.listUsers({ filter: 'externalId eq "external-1"' });
    expect(mocks.userFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { externalId: "external-1", id: { not: "system" } },
      }),
    );
  });

  it("gets users by external or database ID and handles missing users", async () => {
    mocks.userFindFirst.mockResolvedValueOnce(dbUser());
    await expect(manager.getUser("external-1")).resolves.toMatchObject({
      id: "external-1",
    });
    expect(mocks.userFindFirst).toHaveBeenCalledWith({
      where: {
        id: { not: "system" },
        OR: [{ externalId: "external-1" }, { id: "external-1" }],
      },
      include: { groups: true },
    });

    mocks.userFindFirst.mockResolvedValueOnce(null);
    await expect(manager.getUser("missing")).resolves.toBeUndefined();
  });

  it("finds users by username", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());

    await expect(manager.findUserByUserName("alice")).resolves.toMatchObject({
      id: "user-1",
    });
    expect(mocks.userFindFirst).toHaveBeenCalledWith({
      where: { username: "alice", id: { not: "system" } },
      include: { groups: true },
    });
  });

  it("creates users with a generated profile picture and SCIM credentials", async () => {
    const result = await manager.createUser({
      userName: "alice",
      externalId: "external-1",
      displayName: "Alice",
      email: "alice@example.test",
    });

    const createData = mocks.userCreate.mock.calls[0][0].data;
    expect(mocks.createFromSource).toHaveBeenCalledWith(
      createData.profilePictureObjectId,
      expect.any(Function),
      {},
      ["internal:read", `${createData.id}:read`],
    );
    expect(createData.authMecs).toEqual({
      create: {
        mec: AuthMec.Scim,
        version: 1,
        credentials: { externalId: "external-1" },
      },
    });
    const source = mocks.createFromSource.mock
      .calls[0][1] as () => Promise<Buffer>;
    await source();
    expect(mocks.toPng).toHaveBeenCalledWith("external-1", 256);
    expect(result.userName).toBe("alice");
  });

  it("rejects duplicate users with a SCIM uniqueness error", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());

    await expect(
      manager.createUser({ userName: "alice" }),
    ).rejects.toMatchObject({
      name: "ScimError",
      statusCode: 409,
      scimType: "uniqueness",
      message: "User already exists",
    });
    expect(mocks.userCreate).not.toHaveBeenCalled();
  });

  it("replaces users and revokes sessions when disabled", async () => {
    mocks.userFindFirst
      .mockResolvedValueOnce(dbUser())
      .mockResolvedValueOnce(null);
    mocks.userUpdate.mockResolvedValue(dbUser({ enabled: false, groups: [] }));
    mocks.searchSessions.mockResolvedValue([
      { token: "one" },
      { token: "two" },
    ]);

    await manager.replaceUser("external-1", {
      userName: "alice",
      displayName: "Alice",
      active: false,
    });

    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        username: "alice",
        externalId: undefined,
        displayName: "Alice",
        email: "",
        enabled: false,
      },
      include: { groups: true },
    });
    expect(mocks.searchSessions).toHaveBeenCalledWith({ userId: "user-1" });
    expect(mocks.signoutByToken).toHaveBeenCalledTimes(2);
  });

  it("rejects replacing missing users and duplicate usernames", async () => {
    await expect(
      manager.replaceUser("missing", { userName: "alice" }),
    ).rejects.toMatchObject({
      statusCode: 404,
    });

    mocks.userFindFirst
      .mockResolvedValueOnce(dbUser())
      .mockResolvedValueOnce(dbUser({ id: "other" }));
    await expect(
      manager.replaceUser("user-1", { userName: "taken" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "Username already taken",
    });
  });

  it("patches supported user fields and revokes sessions when deactivated", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());
    mocks.userUpdate.mockResolvedValue(dbUser({ enabled: false, groups: [] }));
    mocks.searchSessions.mockResolvedValue([{ token: "token-1" }]);

    await manager.patchUser("user-1", [
      { op: "replace", path: "displayName", value: "Updated" },
      { op: "replace", path: "emails", value: [{ value: "new@example.test" }] },
      { op: "replace", path: "active", value: "false" },
    ]);

    expect(mocks.userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        displayName: "Updated",
        email: "new@example.test",
        enabled: false,
      },
      include: { groups: true },
    });
    expect(mocks.signoutByToken).toHaveBeenCalledWith("token-1");
  });

  it("supports removing email and active values", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());

    await manager.patchUser("user-1", [
      { op: "remove", path: "emails.value" },
      { op: "remove", path: "active" },
    ]);

    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { email: "", enabled: false } }),
    );
  });

  it("rejects unsupported paths and invalid patch values", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());

    await expect(
      manager.patchUser("user-1", [
        { op: "replace", path: "unknown", value: true },
      ]),
    ).rejects.toMatchObject({ statusCode: 400, scimType: "invalidPath" });
    await expect(
      manager.patchUser("user-1", [
        { op: "replace", path: "active", value: 1 },
      ]),
    ).rejects.toMatchObject({ statusCode: 400, scimType: "invalidValue" });
  });

  it("deletes users after revoking all sessions", async () => {
    mocks.userFindFirst.mockResolvedValue(dbUser());
    mocks.searchSessions.mockResolvedValue([{ token: "token-1" }]);

    await manager.deleteUser("user-1");

    expect(mocks.signoutByToken).toHaveBeenCalledWith("token-1");
    expect(mocks.userDelete).toHaveBeenCalledWith({ where: { id: "user-1" } });
  });

  it("lists groups with displayName filters and pagination", async () => {
    mocks.groupFindMany.mockResolvedValue([dbGroup()]);
    mocks.groupCount.mockResolvedValue(1);

    const result = await manager.listGroups({
      filter: 'displayName eq "Players"',
      startIndex: 2,
      count: 10,
    });

    expect(mocks.groupFindMany).toHaveBeenCalledWith({
      where: { name: "Players" },
      include: { users: true },
      orderBy: { name: "asc" },
      skip: 1,
      take: 10,
    });
    expect(result.totalResults).toBe(1);
    expect(result.startIndex).toBe(2);
    expect(result.Resources[0].members).toHaveLength(1);
  });

  it("gets a group or returns undefined", async () => {
    mocks.groupFindUnique.mockResolvedValueOnce(dbGroup());
    await expect(manager.getGroup("group-1")).resolves.toMatchObject({
      id: "group-1",
    });

    mocks.groupFindUnique.mockResolvedValueOnce(null);
    await expect(manager.getGroup("missing")).resolves.toBeUndefined();
  });

  it("creates groups and resolves external member IDs", async () => {
    mocks.userFindMany.mockResolvedValue([{ id: "user-1" }, { id: "user-2" }]);

    await manager.createGroup({
      displayName: "Players",
      members: [{ value: "external-1" }, { value: "user-2" }],
    });

    expect(mocks.userFindMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { externalId: "external-1" },
          { id: "external-1" },
          { externalId: "user-2" },
          { id: "user-2" },
        ],
      },
      select: { id: true },
    });
    expect(mocks.groupCreate).toHaveBeenCalledWith({
      data: {
        name: "Players",
        users: { connect: [{ id: "user-1" }, { id: "user-2" }] },
      },
      include: { users: true },
    });
  });

  it("rejects duplicate and missing groups", async () => {
    mocks.groupFindUnique.mockResolvedValue(dbGroup());
    await expect(
      manager.createGroup({ displayName: "Players" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: "Group already exists",
    });

    mocks.groupFindUnique.mockResolvedValue(null);
    await expect(
      manager.replaceGroup("missing", { displayName: "Players" }),
    ).rejects.toMatchObject({
      statusCode: 404,
      message: "Group not found",
    });
    await expect(manager.patchGroup("missing", [])).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(manager.deleteGroup("missing")).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it("replaces group names and membership", async () => {
    mocks.groupFindUnique.mockResolvedValue(dbGroup());
    mocks.userFindMany.mockResolvedValue([{ id: "user-2" }]);

    await manager.replaceGroup("group-1", {
      displayName: "Updated",
      members: [{ value: "external-2" }],
    });

    expect(mocks.groupUpdate).toHaveBeenCalledWith({
      where: { id: "group-1" },
      data: { name: "Updated", users: { set: [{ id: "user-2" }] } },
      include: { users: true },
    });
  });

  it("patches group names and adds or removes members", async () => {
    mocks.groupFindUnique.mockResolvedValue(
      dbGroup({ users: [{ id: "user-1" }, { id: "user-3" }] }),
    );
    mocks.userFindMany
      .mockResolvedValueOnce([{ id: "user-2" }])
      .mockResolvedValueOnce([{ id: "user-3" }]);

    await manager.patchGroup("group-1", [
      { op: "replace", path: "displayName", value: "Updated" },
      { op: "add", path: "members", value: [{ value: "external-2" }] },
      {
        op: "remove",
        path: 'members[value eq "user-3"]',
        value: [{ value: "user-3" }],
      },
    ]);

    expect(mocks.groupUpdate).toHaveBeenCalledWith({
      where: { id: "group-1" },
      data: {
        name: "Updated",
        users: { set: [{ id: "user-1" }, { id: "user-2" }] },
      },
      include: { users: true },
    });
  });

  it("replaces all group members for replace operations", async () => {
    mocks.groupFindUnique.mockResolvedValue(
      dbGroup({ users: [{ id: "user-1" }] }),
    );
    mocks.userFindMany.mockResolvedValue([{ id: "user-2" }]);

    await manager.patchGroup("group-1", [
      { op: "replace", path: "members", value: [{ value: "external-2" }] },
    ]);

    expect(mocks.groupUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { users: { set: [{ id: "user-2" }] } },
      }),
    );
  });

  it("rejects unsupported group patch paths", async () => {
    mocks.groupFindUnique.mockResolvedValue(dbGroup());

    await expect(
      manager.patchGroup("group-1", [
        { op: "add", path: "unknown", value: [] },
      ]),
    ).rejects.toMatchObject({ statusCode: 400, scimType: "invalidPath" });
  });

  it("deletes groups", async () => {
    mocks.groupFindUnique.mockResolvedValue(dbGroup());

    await manager.deleteGroup("group-1");

    expect(mocks.groupDelete).toHaveBeenCalledWith({
      where: { id: "group-1" },
    });
  });

  it("exposes SCIM error details", () => {
    const error = new ScimError(400, "invalidValue", "Bad value");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("ScimError");
    expect(error.statusCode).toBe(400);
    expect(error.scimType).toBe("invalidValue");
    expect(error.message).toBe("Bad value");
  });
});
