import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./simple.get";
import postHandler from "./simple.post";

const mocks = vi.hoisted(() => ({
  getAuthProviders: vi.fn(),
  invitationFindUnique: vi.fn(),
  userCount: vi.fn(),
  transaction: vi.fn(),
  linkedAuthMecCreate: vi.fn(),
  invitationDeleteMany: vi.fn(),
  runTaskGroupByName: vi.fn(),
  createHashArgon2: vi.fn(),
  createFromSource: vi.fn(),
  addUser: vi.fn(),
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
  createHashArgon2: mocks.createHashArgon2,
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    invitation: {
      findUnique: mocks.invitationFindUnique,
      deleteMany: mocks.invitationDeleteMany,
    },
    user: { count: mocks.userCount },
    linkedAuthMec: { create: mocks.linkedAuthMecCreate },
    $transaction: mocks.transaction,
  },
}));

vi.mock("~/server/internal/tasks", () => ({
  default: { runTaskGroupByName: mocks.runTaskGroupByName },
}));

vi.mock("~/server/internal/objects", () => ({
  default: { createFromSource: mocks.createFromSource },
}));

vi.mock("~/server/internal/userstats", () => ({
  default: { addUser: mocks.addUser },
}));

vi.mock("jdenticon", () => ({
  toPng: vi.fn(() => Buffer.from("png")),
}));

const validBody = {
  username: "alice1",
  email: "alice@example.com",
  invitation: "invite-1",
  password: "password123",
};

describe("GET /api/v1/auth/signup/simple", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthProviders.mockReturnValue({ Simple: true });
  });

  it("rejects with 403 when simple auth is disabled", async () => {
    mocks.getAuthProviders.mockReturnValue({ Simple: false });
    await expect(
      getHandler(makeEvent({ path: "/api/v1/auth/signup/simple?id=invite-1" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the invite id is missing", async () => {
    await expect(
      getHandler(makeEvent({ path: "/api/v1/auth/signup/simple" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns the invitation for a valid id", async () => {
    const invitation = { id: "invite-1", isAdmin: false };
    mocks.invitationFindUnique.mockResolvedValue(invitation);

    const result = await getHandler(
      makeEvent({ path: "/api/v1/auth/signup/simple?id=invite-1" }),
    );

    expect(result).toEqual(invitation);
    expect(mocks.runTaskGroupByName).toHaveBeenCalledWith(
      "cleanup:invitations",
    );
  });

  it("rejects with 404 for an unknown invitation", async () => {
    mocks.invitationFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ path: "/api/v1/auth/signup/simple?id=nope" })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("POST /api/v1/auth/signup/simple", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthProviders.mockReturnValue({ Simple: true });
    mocks.createHashArgon2.mockResolvedValue("hashed-password");
    mocks.createFromSource.mockResolvedValue(undefined);
    mocks.addUser.mockResolvedValue(undefined);
    mocks.userCount.mockResolvedValue(0);
    // $transaction receives [linkedAuthMec.create(...), invitation.deleteMany(...)]
    mocks.transaction.mockImplementation((queries: unknown[]) =>
      Promise.all(queries),
    );
    mocks.linkedAuthMecCreate.mockResolvedValue({
      user: { id: "new-user-id", username: "alice1" },
    });
    mocks.invitationDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("rejects with 403 when simple auth is disabled", async () => {
    mocks.getAuthProviders.mockReturnValue({ Simple: false });
    await expect(
      postHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the body is invalid", async () => {
    // username too short (< 5)
    await expect(
      postHandler(makeEvent({ body: { ...validBody, username: "ab" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    // password too short (< 8)
    await expect(
      postHandler(makeEvent({ body: { ...validBody, password: "short" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    // invalid email
    await expect(
      postHandler(makeEvent({ body: { ...validBody, email: "not-an-email" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 401 for an invalid invitation", async () => {
    mocks.invitationFindUnique.mockResolvedValue(null);
    await expect(
      postHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("rejects with 400 when the username is taken", async () => {
    mocks.invitationFindUnique.mockResolvedValue({
      id: "invite-1",
      username: null,
      email: null,
      isAdmin: false,
    });
    mocks.userCount.mockResolvedValue(1);

    await expect(
      postHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates the user and consumes the invitation", async () => {
    mocks.invitationFindUnique.mockResolvedValue({
      id: "invite-1",
      username: null,
      email: null,
      isAdmin: false,
    });

    const result = await postHandler(makeEvent({ body: validBody }));

    expect(result).toEqual({ id: "new-user-id", username: "alice1" });
    expect(mocks.createHashArgon2).toHaveBeenCalledWith("password123");
    expect(mocks.createFromSource).toHaveBeenCalled();
    expect(mocks.addUser).toHaveBeenCalled();
    expect(mocks.invitationDeleteMany).toHaveBeenCalledWith({
      where: { id: "invite-1" },
    });
  });

  it("overrides username/email from the invitation when set", async () => {
    mocks.invitationFindUnique.mockResolvedValue({
      id: "invite-1",
      username: "inviteduser",
      email: "invited@example.com",
      isAdmin: true,
    });
    mocks.userCount.mockResolvedValue(0);

    await postHandler(makeEvent({ body: validBody }));

    // The user count check should use the invitation's username
    expect(mocks.userCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { username: "inviteduser" },
      }),
    );
    // The created user should be admin per the invitation
    expect(mocks.linkedAuthMecCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user: expect.objectContaining({
            create: expect.objectContaining({
              username: "inviteduser",
              email: "invited@example.com",
              admin: true,
            }),
          }),
        }),
      }),
    );
  });

  it("uses displayName when provided, falling back to username", async () => {
    mocks.invitationFindUnique.mockResolvedValue({
      id: "invite-1",
      username: null,
      email: null,
      isAdmin: false,
    });

    await postHandler(
      makeEvent({ body: { ...validBody, displayName: "Alice A." } }),
    );

    expect(mocks.linkedAuthMecCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          user: expect.objectContaining({
            create: expect.objectContaining({ displayName: "Alice A." }),
          }),
        }),
      }),
    );
  });
});
