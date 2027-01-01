import { describe, it, expect, beforeEach, vi } from "vitest";
import { APITokenMode } from "~/prisma/client/enums";
import { mcpAuthenticator } from "./auth";
import { hashMcpToken, generateMcpToken } from "./token";

const mocks = vi.hoisted(() => ({
  findUniqueToken: vi.fn(),
  findUniqueUser: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: { findUnique: mocks.findUniqueToken },
    user: { findUnique: mocks.findUniqueUser },
  },
}));

vi.mock("~/server/internal/acls", () => ({
  default: {},
  systemACLs: ["mcp:access", "runtime-logs:read", "task:read", "audit:read"],
  userACLs: ["mcp:access", "read", "store:read"],
}));

function makeRequest(headers: Record<string, string>) {
  return { headers: new Headers(headers) };
}

describe("mcpAuthenticator", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects requests with no Authorization header", async () => {
    const result = await mcpAuthenticator.authenticate(makeRequest({}));
    expect(result).toBeUndefined();
  });

  it("rejects requests with a Cookie header (browser sessions)", async () => {
    const result = await mcpAuthenticator.authenticate(
      makeRequest({
        Authorization: "Bearer hw_mcp_abc",
        Cookie: "headwater-token=xyz",
      }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects non-Bearer authorization", async () => {
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Basic abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects unknown tokens", async () => {
    mocks.findUniqueToken.mockResolvedValue(null);
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_unknown" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects Client-mode tokens", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-1",
      mode: APITokenMode.Client,
      acls: ["mcp:access"],
      expiresAt: new Date(Date.now() + 60_000),
      userId: "user-1",
    });
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects tokens without mcp:access ACL", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-1",
      mode: APITokenMode.System,
      acls: ["task:read"],
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects tokens without expiry", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-1",
      mode: APITokenMode.System,
      acls: ["mcp:access"],
      expiresAt: null,
    });
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects expired tokens", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-1",
      mode: APITokenMode.System,
      acls: ["mcp:access"],
      expiresAt: new Date(Date.now() - 1000),
    });
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("authenticates a valid System token as admin profile", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-1",
      mode: APITokenMode.System,
      acls: ["mcp:access", "runtime-logs:read"],
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toMatchObject({
      profile: "admin",
      tokenMode: APITokenMode.System,
      tokenId: "tok-1",
      acls: ["mcp:access", "runtime-logs:read"],
    });
    expect(result?.userId).toBeUndefined();
  });

  it("authenticates a valid User token as user profile", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-2",
      mode: APITokenMode.User,
      acls: ["mcp:access", "read"],
      expiresAt: new Date(Date.now() + 60_000),
      userId: "user-1",
    });
    mocks.findUniqueUser.mockResolvedValue({ id: "user-1", enabled: true });

    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toMatchObject({
      profile: "user",
      tokenMode: APITokenMode.User,
      tokenId: "tok-2",
      userId: "user-1",
    });
  });

  it("rejects User tokens for disabled users", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-2",
      mode: APITokenMode.User,
      acls: ["mcp:access"],
      expiresAt: new Date(Date.now() + 60_000),
      userId: "user-1",
    });
    mocks.findUniqueUser.mockResolvedValue({ id: "user-1", enabled: false });

    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("rejects User tokens for deleted users", async () => {
    mocks.findUniqueToken.mockResolvedValue({
      id: "tok-2",
      mode: APITokenMode.User,
      acls: ["mcp:access"],
      expiresAt: new Date(Date.now() + 60_000),
      userId: "user-1",
    });
    mocks.findUniqueUser.mockResolvedValue(null);

    const result = await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: "Bearer hw_mcp_abc" }),
    );
    expect(result).toBeUndefined();
  });

  it("looks up tokens by hash, not raw token", async () => {
    mocks.findUniqueToken.mockResolvedValue(null);
    const raw = generateMcpToken();
    await mcpAuthenticator.authenticate(
      makeRequest({ Authorization: `Bearer ${raw}` }),
    );
    expect(mocks.findUniqueToken).toHaveBeenCalledWith({
      where: { tokenHash: hashMcpToken(raw) },
    });
  });
});

describe("mcpAuthenticator.authorize", () => {
  it("allows matching profile and ACL", () => {
    const principal = {
      profile: "admin" as const,
      tokenMode: APITokenMode.System,
      tokenId: "tok-1",
      acls: ["mcp:access", "runtime-logs:read"],
    };
    expect(
      mcpAuthenticator.authorize(principal, "admin", "runtime-logs:read"),
    ).toBe(true);
  });

  it("denies wrong profile", () => {
    const principal = {
      profile: "user" as const,
      tokenMode: APITokenMode.User,
      tokenId: "tok-1",
      userId: "user-1",
      acls: ["mcp:access", "runtime-logs:read"],
    };
    expect(
      mcpAuthenticator.authorize(principal, "admin", "runtime-logs:read"),
    ).toBe(false);
  });

  it("denies missing ACL", () => {
    const principal = {
      profile: "admin" as const,
      tokenMode: APITokenMode.System,
      tokenId: "tok-1",
      acls: ["mcp:access"],
    };
    expect(
      mcpAuthenticator.authorize(principal, "admin", "runtime-logs:read"),
    ).toBe(false);
  });
});
