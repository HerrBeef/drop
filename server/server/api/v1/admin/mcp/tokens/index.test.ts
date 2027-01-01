import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import presetsHandler from "../presets.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  aPITokenFindMany: vi.fn(),
  aPITokenCreate: vi.fn(),
  logFromRequest: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
  systemACLs: [
    "mcp:access",
    "mcp:tokens:manage",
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
  userACLs: ["mcp:access", "read"],
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: {
      findMany: mocks.aPITokenFindMany,
      create: mocks.aPITokenCreate,
    },
  },
}));

vi.mock("~/server/internal/audit", () => ({
  default: { logFromRequest: mocks.logFromRequest },
}));

describe("GET /api/v1/admin/mcp/presets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(presetsHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("requires mcp:tokens:manage ACL", async () => {
    await presetsHandler(makeEvent({}));
    expect(mocks.allowSystemACL).toHaveBeenCalledWith(expect.anything(), [
      "mcp:tokens:manage",
    ]);
  });

  it("returns all MCP token presets", async () => {
    const result = await presetsHandler(makeEvent({}));
    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
    expect(result[0]).toHaveProperty("name");
    expect(result[0]).toHaveProperty("description");
    expect(result[0]).toHaveProperty("acls");
  });
});

describe("GET /api/v1/admin/mcp/tokens", () => {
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

  it("returns MCP tokens without secrets", async () => {
    const tokens = [{ id: "tok-1", name: "CI" }];
    mocks.aPITokenFindMany.mockResolvedValue(tokens);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(tokens);
    expect(mocks.aPITokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tokenHash: { not: null } }),
        omit: { token: true, tokenHash: true },
      }),
    );
  });
});

describe("POST /api/v1/admin/mcp/tokens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.aPITokenCreate.mockImplementation(({ data }) =>
      Promise.resolve({ id: "tok-1", ...data }),
    );
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "CI",
            preset: "admin-readonly",
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates an admin MCP token and returns the raw token once", async () => {
    const result = await createHandler(
      makeEvent({
        body: {
          name: "CI diagnostics",
          preset: "admin-readonly",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      }),
    );

    expect(result).toHaveProperty("id");
    expect(result).toHaveProperty("token");
    expect((result as { token: string }).token.startsWith("hw_mcp_")).toBe(
      true,
    );
    expect(result).toHaveProperty("expiresAt");
  });

  it("rejects unknown presets with 400", async () => {
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "CI",
            preset: "nonexistent",
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects user-mode presets on the admin endpoint", async () => {
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "CI",
            preset: "user-readonly",
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("does not leak the raw token into audit metadata", async () => {
    await createHandler(
      makeEvent({
        body: {
          name: "CI",
          preset: "admin-readonly",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      }),
    );

    expect(mocks.logFromRequest).toHaveBeenCalled();
    const auditCall = mocks.logFromRequest.mock.calls[0];
    const metadata = auditCall[2]?.metadata as Record<string, unknown>;
    expect(metadata).toBeDefined();
    const metadataStr = JSON.stringify(metadata);
    expect(metadataStr).not.toContain("hw_mcp_");
  });
});
