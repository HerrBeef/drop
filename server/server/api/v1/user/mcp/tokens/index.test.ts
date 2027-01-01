import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import presetsHandler from "../presets.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  aPITokenFindMany: vi.fn(),
  aPITokenCreate: vi.fn(),
  logFromRequest: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
  systemACLs: ["mcp:access"],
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

describe("GET /api/v1/user/mcp/presets", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(presetsHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns only user-mode presets", async () => {
    const result = await presetsHandler(makeEvent({}));
    expect(Array.isArray(result)).toBe(true);
    for (const preset of result as Array<{ mode: string }>) {
      expect(preset.mode).toBe("User");
    }
  });
});

describe("GET /api/v1/user/mcp/tokens", () => {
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

  it("returns only the authenticated user's MCP tokens", async () => {
    mocks.aPITokenFindMany.mockResolvedValue([]);
    await listHandler(makeEvent({}));
    expect(mocks.aPITokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user-1",
          tokenHash: { not: null },
        }),
      }),
    );
  });
});

describe("POST /api/v1/user/mcp/tokens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.aPITokenCreate.mockImplementation(({ data }) =>
      Promise.resolve({ id: "tok-1", ...data }),
    );
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "My token",
            preset: "user-readonly",
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a user MCP token bound to the authenticated user", async () => {
    const result = await createHandler(
      makeEvent({
        body: {
          name: "My MCP token",
          preset: "user-readonly",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      }),
    );

    expect(result).toHaveProperty("token");
    expect((result as { token: string }).token.startsWith("hw_mcp_")).toBe(
      true,
    );
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "user-1" }),
    });
  });

  it("rejects admin-mode presets on the user endpoint", async () => {
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "My token",
            preset: "admin-readonly",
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
          name: "My token",
          preset: "user-readonly",
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      }),
    );

    const auditCall = mocks.logFromRequest.mock.calls[0];
    const metadata = auditCall[2]?.metadata as Record<string, unknown>;
    const metadataStr = JSON.stringify(metadata);
    expect(metadataStr).not.toContain("hw_mcp_");
  });
});
