import { describe, it, expect, beforeEach, vi } from "vitest";
import { APITokenMode } from "~/prisma/client/enums";
import {
  hashMcpToken,
  generateMcpToken,
  createMcpToken,
  revokeMcpToken,
  validatePresetAcls,
  MCP_TOKEN_PRESETS,
} from "./token";

const mocks = vi.hoisted(() => ({
  aPITokenCreate: vi.fn(),
  aPITokenDeleteMany: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: {
      create: mocks.aPITokenCreate,
      deleteMany: mocks.aPITokenDeleteMany,
    },
  },
}));

vi.mock("~/server/internal/acls", () => ({
  default: {},
  systemACLs: [
    "mcp:access",
    "runtime-logs:read",
    "task:read",
    "task:start",
    "audit:read",
    "maintenance:read",
    "settings:read",
    "settings:update",
    "game:read",
    "game:update",
    "library:read",
    "user:read",
  ],
  userACLs: [
    "mcp:access",
    "read",
    "store:read",
    "collections:read",
    "collections:new",
    "collections:delete",
    "collections:add",
    "collections:remove",
    "library:add",
    "library:remove",
    "notifications:read",
    "notifications:mark",
    "notifications:delete",
    "clients:read",
    "clients:revoke",
    "sessions:read",
    "sessions:revoke",
    "audit:read",
    "playtime:read",
    "settings:read",
  ],
}));

describe("hashMcpToken", () => {
  it("produces a consistent SHA-256 hex digest", () => {
    const hash = hashMcpToken("test-token");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashMcpToken("test-token"));
  });

  it("produces different hashes for different tokens", () => {
    expect(hashMcpToken("a")).not.toBe(hashMcpToken("b"));
  });
});

describe("generateMcpToken", () => {
  it("generates tokens with the hw_mcp_ prefix", () => {
    const token = generateMcpToken();
    expect(token.startsWith("hw_mcp_")).toBe(true);
  });

  it("generates unique tokens", () => {
    const tokens = new Set(
      Array.from({ length: 100 }, () => generateMcpToken()),
    );
    expect(tokens.size).toBe(100);
  });
});

describe("validatePresetAcls", () => {
  it("returns no invalid ACLs for all presets", () => {
    for (const name of Object.keys(MCP_TOKEN_PRESETS)) {
      const invalid = validatePresetAcls(
        name as keyof typeof MCP_TOKEN_PRESETS,
      );
      expect(invalid).toEqual([]);
    }
  });
});

describe("createMcpToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.aPITokenCreate.mockImplementation(({ data }) =>
      Promise.resolve({ id: "tok-1", ...data }),
    );
  });

  it("creates a System token with hashed secret", async () => {
    const result = await createMcpToken({
      name: "CI diagnostics",
      preset: "admin-readonly",
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    expect(result.rawToken.startsWith("hw_mcp_")).toBe(true);
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        mode: APITokenMode.System,
        name: "CI diagnostics",
        tokenHash: hashMcpToken(result.rawToken),
      }),
    });
    // The raw token must NOT be stored in the token field
    const callData = mocks.aPITokenCreate.mock.calls[0][0].data;
    expect(callData.token).not.toBe(result.rawToken);
  });

  it("creates a User token with userId", async () => {
    await createMcpToken({
      name: "My MCP token",
      preset: "user-readonly",
      expiresAt: new Date(Date.now() + 86_400_000),
      userId: "user-1",
    });

    expect(mocks.aPITokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        mode: APITokenMode.User,
        userId: "user-1",
      }),
    });
  });

  it("rejects User preset without userId", async () => {
    await expect(
      createMcpToken({
        name: "test",
        preset: "user-readonly",
        expiresAt: new Date(Date.now() + 86_400_000),
      }),
    ).rejects.toThrow("userId");
  });

  it("rejects past expiry", async () => {
    await expect(
      createMcpToken({
        name: "test",
        preset: "admin-readonly",
        expiresAt: new Date(Date.now() - 1000),
      }),
    ).rejects.toThrow("future");
  });
});

describe("revokeMcpToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes only MCP tokens (tokenHash not null)", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 1 });
    const result = await revokeMcpToken("tok-1");
    expect(result).toBe(true);
    expect(mocks.aPITokenDeleteMany).toHaveBeenCalledWith({
      where: { id: "tok-1", tokenHash: { not: null } },
    });
  });

  it("returns false when no token was deleted", async () => {
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 0 });
    const result = await revokeMcpToken("nonexistent");
    expect(result).toBe(false);
  });
});
