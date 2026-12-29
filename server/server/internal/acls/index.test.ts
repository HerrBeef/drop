import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APITokenMode } from "~/prisma/client/enums";
import type { MinimumRequestObject } from "~/server/h3";
import aclManager, { systemACLs, userACLs } from ".";
import { systemACLDescriptions, userACLDescriptions } from "./descriptions";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  findToken: vi.fn(),
  findUser: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    aPIToken: { findUnique: mocks.findToken },
    user: { findUnique: mocks.findUser },
  },
}));

vi.mock("../session", () => ({
  default: { getSession: mocks.getSession },
}));

function makeRequest(authorization?: string): MinimumRequestObject {
  return {
    headers: new Headers(
      authorization ? { Authorization: authorization } : undefined,
    ),
  } as unknown as MinimumRequestObject;
}

function makeSession(overrides: Record<string, unknown> = {}) {
  return {
    authenticated: {
      userId: "user-1",
      level: 2,
      requiredLevel: 1,
      superleveledExpiry: undefined,
      ...overrides,
    },
  };
}

describe("aclManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue(null);
    mocks.findToken.mockResolvedValue(null);
    mocks.findUser.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("rejects user ACL checks without a request", async () => {
    await expect(aclManager.getUserIdACL(undefined, ["read"])).rejects.toThrow(
      "Native web requests not available",
    );
  });

  it("allows an authenticated session with a sufficient level", async () => {
    mocks.getSession.mockResolvedValue(makeSession());

    await expect(
      aclManager.getUserIdACL(makeRequest(), ["read"]),
    ).resolves.toBe("user-1");
    expect(mocks.findToken).not.toHaveBeenCalled();
  });

  it("rejects an authenticated session below the required level", async () => {
    mocks.getSession.mockResolvedValue(
      makeSession({ level: 0, requiredLevel: 1 }),
    );

    await expect(
      aclManager.getUserIdACL(makeRequest(), ["read"]),
    ).resolves.toBeUndefined();
  });

  it.each([undefined, "Basic token", "Bearer", "bearer token"])(
    "rejects missing or malformed authorization header %s",
    async (authorization) => {
      await expect(
        aclManager.getUserIdACL(makeRequest(authorization), ["read"]),
      ).resolves.toBeUndefined();
      expect(mocks.findToken).not.toHaveBeenCalled();
    },
  );

  it("allows a user or client token with any requested ACL", async () => {
    mocks.findToken.mockResolvedValue({
      userId: "user-2",
      acls: ["object:read", "library:add"],
    });

    await expect(
      aclManager.getUserIdACL(makeRequest("Bearer token"), [
        "read",
        "library:add",
      ]),
    ).resolves.toBe("user-2");
    expect(mocks.findToken).toHaveBeenCalledWith({
      where: {
        token: "token",
        mode: { in: [APITokenMode.User, APITokenMode.Client] },
      },
    });
  });

  it("rejects a token without a matching ACL", async () => {
    mocks.findToken.mockResolvedValue({ userId: "user-2", acls: ["read"] });

    await expect(
      aclManager.getUserIdACL(makeRequest("Bearer token"), ["object:delete"]),
    ).resolves.toBeUndefined();
  });

  it("rejects an unknown token", async () => {
    await expect(
      aclManager.getUserIdACL(makeRequest("Bearer token"), ["read"]),
    ).resolves.toBeUndefined();
  });

  it("throws when a user token has no userId", async () => {
    mocks.findToken.mockResolvedValue({ userId: null, acls: ["read"] });

    await expect(
      aclManager.getUserIdACL(makeRequest("Bearer token"), ["read"]),
    ).rejects.toThrow("No userId on user or client token");
  });

  it("fetches the user after authorizing the request", async () => {
    mocks.getSession.mockResolvedValue(makeSession());
    mocks.findUser.mockResolvedValue({ id: "user-1", username: "player" });

    await expect(
      aclManager.getUserACL(makeRequest(), ["read"]),
    ).resolves.toEqual({ id: "user-1", username: "player" });
    expect(mocks.findUser).toHaveBeenCalledWith({
      where: { id: "user-1" },
    });
  });

  it("returns undefined when the authorized user no longer exists", async () => {
    mocks.getSession.mockResolvedValue(makeSession());

    await expect(
      aclManager.getUserACL(makeRequest(), ["read"]),
    ).resolves.toBeUndefined();
  });

  it("allows a superlevel session with a future expiry", async () => {
    mocks.getSession.mockResolvedValue(
      makeSession({ superleveledExpiry: Date.now() + 60_000 }),
    );

    await expect(aclManager.allowUserSuperlevel(makeRequest())).resolves.toBe(
      "user-1",
    );
  });

  it.each([
    null,
    makeSession({ level: 0, requiredLevel: 1 }),
    makeSession({ superleveledExpiry: undefined }),
    makeSession({ superleveledExpiry: Date.now() - 1 }),
  ])("rejects an invalid superlevel session", async (session) => {
    mocks.getSession.mockResolvedValue(session);

    await expect(
      aclManager.allowUserSuperlevel(makeRequest()),
    ).resolves.toBeUndefined();
  });

  it("allows an admin session with a sufficient level for system ACLs", async () => {
    mocks.getSession.mockResolvedValue(makeSession());
    mocks.findUser.mockResolvedValue({ admin: true });

    await expect(
      aclManager.allowSystemACL(makeRequest(), ["task:start"]),
    ).resolves.toBe(true);
  });

  it("rejects a non-admin session for system ACLs", async () => {
    mocks.getSession.mockResolvedValue(makeSession());
    mocks.findUser.mockResolvedValue({ admin: false });

    await expect(
      aclManager.allowSystemACL(makeRequest(), ["task:start"]),
    ).resolves.toBe(false);
  });

  it("rejects an admin session below the required level", async () => {
    mocks.getSession.mockResolvedValue(
      makeSession({ level: 0, requiredLevel: 1 }),
    );
    mocks.findUser.mockResolvedValue({ admin: true });

    await expect(
      aclManager.allowSystemACL(makeRequest(), ["task:start"]),
    ).resolves.toBe(false);
  });

  it("allows a system token with an empty ACL requirement", async () => {
    mocks.findToken.mockResolvedValue({
      mode: APITokenMode.System,
      acls: [],
    });

    await expect(
      aclManager.allowSystemACL(makeRequest("Bearer system-token"), []),
    ).resolves.toBe(true);
  });

  it("rejects a non-system token for system ACLs", async () => {
    mocks.findToken.mockResolvedValue({
      mode: APITokenMode.User,
      acls: ["task:start"],
    });

    await expect(
      aclManager.allowSystemACL(makeRequest("Bearer token"), ["task:start"]),
    ).resolves.toBe(false);
  });

  it("allows a system token with a matching ACL", async () => {
    mocks.findToken.mockResolvedValue({
      mode: APITokenMode.System,
      acls: ["task:read", "task:start"],
    });

    await expect(
      aclManager.allowSystemACL(makeRequest("Bearer token"), ["task:start"]),
    ).resolves.toBe(true);
  });

  it("rejects a system token without a matching ACL", async () => {
    mocks.findToken.mockResolvedValue({
      mode: APITokenMode.System,
      acls: ["task:read"],
    });

    await expect(
      aclManager.allowSystemACL(makeRequest("Bearer token"), ["task:start"]),
    ).resolves.toBe(false);
  });

  it("requires every global ACL to pass", async () => {
    vi.spyOn(aclManager, "getUserIdACL").mockResolvedValue("user-1");
    vi.spyOn(aclManager, "allowSystemACL").mockResolvedValue(true);

    await expect(
      aclManager.hasACL(makeRequest(), ["user:read", "system:task:start"]),
    ).resolves.toBe(true);
  });

  it("stops checking global ACLs after the first failure", async () => {
    vi.spyOn(aclManager, "getUserIdACL").mockResolvedValue(undefined);
    const systemCheck = vi
      .spyOn(aclManager, "allowSystemACL")
      .mockResolvedValue(true);

    await expect(
      aclManager.hasACL(makeRequest(), ["user:read", "system:task:start"]),
    ).resolves.toBe(false);
    expect(systemCheck).not.toHaveBeenCalled();
  });

  it("returns token ACLs for an unauthenticated request", async () => {
    mocks.findToken.mockResolvedValue({ acls: ["user:read", "system:setup"] });

    await expect(
      aclManager.fetchAllACLs(makeRequest("Bearer token")),
    ).resolves.toEqual(["user:read", "system:setup"]);
  });

  it("returns undefined when fetching ACLs without a session or token", async () => {
    await expect(
      aclManager.fetchAllACLs(makeRequest()),
    ).resolves.toBeUndefined();
  });

  it("returns only user ACLs for a non-admin session", async () => {
    mocks.getSession.mockResolvedValue(makeSession());
    mocks.findUser.mockResolvedValue({ admin: false });

    const acls = await aclManager.fetchAllACLs(makeRequest());

    expect(acls).toHaveLength(userACLs.length);
    expect(acls?.every((acl) => acl.startsWith("user:"))).toBe(true);
    expect(acls?.some((acl) => acl.startsWith("system:"))).toBe(false);
  });

  it("includes system ACLs for an admin session", async () => {
    mocks.getSession.mockResolvedValue(makeSession());
    mocks.findUser.mockResolvedValue({ admin: true });

    const acls = await aclManager.fetchAllACLs(makeRequest());

    expect(acls).toHaveLength(userACLs.length + systemACLs.length);
    expect(acls?.some((acl) => acl === "system:setup")).toBe(true);
  });

  it("throws when an authenticated session has no user row", async () => {
    mocks.getSession.mockResolvedValue(makeSession());

    await expect(aclManager.fetchAllACLs(makeRequest())).rejects.toThrow(
      "User session without user",
    );
  });
});

describe("ACL registries", () => {
  it("has a description for every user ACL and no extras", () => {
    expect(Object.keys(userACLDescriptions).sort()).toEqual(
      [...userACLs].sort(),
    );
  });

  it("has a description for every system ACL and no extras", () => {
    expect(Object.keys(systemACLDescriptions).sort()).toEqual(
      [...systemACLs].sort(),
    );
  });

  it("does not contain duplicate ACL names", () => {
    expect(new Set(userACLs).size).toBe(userACLs.length);
    expect(new Set(systemACLs).size).toBe(systemACLs.length);
  });
});
