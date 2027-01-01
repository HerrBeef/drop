import { describe, it, expect, beforeEach, vi } from "vitest";
import { APITokenMode } from "~/prisma/client/enums";
import type { McpPrincipal, McpToolDefinition } from "./types";
import { McpToolRegistry } from "./registry";

vi.mock("~/server/internal/acls", () => ({
  default: {},
  systemACLs: ["mcp:access", "runtime-logs:read"],
  userACLs: ["mcp:access", "read"],
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("~/server/internal/audit", () => ({
  default: { log: vi.fn(), logFromRequest: vi.fn() },
}));

const adminPrincipal: McpPrincipal = {
  profile: "admin",
  tokenMode: APITokenMode.System,
  tokenId: "tok-admin",
  acls: ["mcp:access", "runtime-logs:read", "task:read"],
};

const userPrincipal: McpPrincipal = {
  profile: "user",
  tokenMode: APITokenMode.User,
  tokenId: "tok-user",
  userId: "user-1",
  acls: ["mcp:access", "read"],
};

function makeTool(
  overrides: Partial<McpToolDefinition> = {},
): McpToolDefinition {
  return {
    name: "test_tool",
    description: "A test tool",
    profile: "admin",
    requiredAcl: "mcp:access",
    riskClass: "read",
    approvalPolicy: "none",
    rateLimitPerMinute: 60,
    maxResultBytes: 65536,
    auditEvent: "mcp:tool:call",
    inputSchema: null,
    handler: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  };
}

describe("McpToolRegistry", () => {
  let registry: McpToolRegistry;

  beforeEach(() => {
    registry = new McpToolRegistry();
  });

  it("registers and retrieves a tool", () => {
    registry.register(makeTool());
    expect(registry.get("test_tool")).toBeDefined();
    expect(registry.names()).toContain("test_tool");
  });

  it("rejects duplicate registration", () => {
    registry.register(makeTool());
    expect(() => registry.register(makeTool())).toThrow("already registered");
  });

  it("filters tools by profile", () => {
    registry.register(makeTool({ name: "admin_tool", profile: "admin" }));
    registry.register(makeTool({ name: "user_tool", profile: "user" }));

    const adminTools = registry.listForPrincipal(adminPrincipal);
    expect(adminTools.map((t) => t.name)).toEqual(["admin_tool"]);

    const userTools = registry.listForPrincipal(userPrincipal);
    expect(userTools.map((t) => t.name)).toEqual(["user_tool"]);
  });

  it("filters tools by ACL", () => {
    registry.register(
      makeTool({ name: "logs_tool", requiredAcl: "runtime-logs:read" }),
    );
    registry.register(
      makeTool({ name: "basic_tool", requiredAcl: "mcp:access" }),
    );

    const tools = registry.listForPrincipal(adminPrincipal);
    expect(tools.map((t) => t.name).sort()).toEqual([
      "basic_tool",
      "logs_tool",
    ]);

    const userTools = registry.listForPrincipal(userPrincipal);
    // user Principal lacks runtime-logs:read and has profile "user"
    expect(userTools.map((t) => t.name)).toEqual([]);
  });

  it("invokes a tool when authorized", async () => {
    const handler = vi.fn().mockResolvedValue({ result: 42 });
    registry.register(makeTool({ handler }));

    const result = await registry.invoke(adminPrincipal, "test_tool", {});
    expect(result).toEqual({ result: 42 });
    expect(handler).toHaveBeenCalledWith(adminPrincipal, {});
  });

  it("denies invocation for wrong profile", async () => {
    registry.register(makeTool({ profile: "admin" }));
    await expect(
      registry.invoke(userPrincipal, "test_tool", {}),
    ).rejects.toThrow("Access denied");
  });

  it("denies invocation for missing ACL", async () => {
    registry.register(makeTool({ requiredAcl: "runtime-logs:read" }));
    const limitedAdmin: McpPrincipal = {
      ...adminPrincipal,
      acls: ["mcp:access"],
    };
    await expect(
      registry.invoke(limitedAdmin, "test_tool", {}),
    ).rejects.toThrow("Access denied");
  });

  it("throws for unknown tools", async () => {
    await expect(
      registry.invoke(adminPrincipal, "nonexistent", {}),
    ).rejects.toThrow("Unknown MCP tool");
  });

  it("audits successful tool calls with sanitized metadata", async () => {
    const auditModule = await import("~/server/internal/audit");
    const auditLog = auditModule.default.log as ReturnType<typeof vi.fn>;
    auditLog.mockClear();

    const handler = vi.fn().mockResolvedValue({ result: 42 });
    registry.register(makeTool({ handler }));
    await registry.invoke(adminPrincipal, "test_tool", {});

    expect(auditLog).toHaveBeenCalledWith(
      "mcp:tool:call",
      expect.objectContaining({
        success: true,
        metadata: expect.objectContaining({
          principalType: "admin",
          tokenId: "tok-admin",
          tool: "test_tool",
          outcome: "success",
        }),
      }),
    );
  });

  it("audits denied tool calls", async () => {
    const auditModule = await import("~/server/internal/audit");
    const auditLog = auditModule.default.log as ReturnType<typeof vi.fn>;
    auditLog.mockClear();

    registry.register(makeTool({ profile: "admin" }));
    await expect(
      registry.invoke(userPrincipal, "test_tool", {}),
    ).rejects.toThrow("Access denied");

    expect(auditLog).toHaveBeenCalledWith(
      "mcp:tool:denied",
      expect.objectContaining({
        success: false,
        metadata: expect.objectContaining({
          outcome: "denied",
        }),
      }),
    );
  });

  it("never records raw input values in audit metadata", async () => {
    const auditModule = await import("~/server/internal/audit");
    const auditLog = auditModule.default.log as ReturnType<typeof vi.fn>;
    auditLog.mockClear();

    const handler = vi.fn().mockResolvedValue({ ok: true });
    registry.register(makeTool({ handler }));
    await registry.invoke(adminPrincipal, "test_tool", {
      secret: "super-secret-value",
    });

    for (const call of auditLog.mock.calls) {
      const metadataStr = JSON.stringify(call[1]?.metadata ?? {});
      expect(metadataStr).not.toContain("super-secret-value");
      const descStr = String(call[1]?.description ?? "");
      expect(descStr).not.toContain("super-secret-value");
    }
  });

  it("does not record caller-controlled unknown tool names in audit", async () => {
    const auditModule = await import("~/server/internal/audit");
    const auditLog = auditModule.default.log as ReturnType<typeof vi.fn>;
    auditLog.mockClear();

    await expect(
      registry.invoke(adminPrincipal, "secret-tool-name-leak", {}),
    ).rejects.toThrow("Unknown MCP tool");

    for (const call of auditLog.mock.calls) {
      const metadataStr = JSON.stringify(call[1]?.metadata ?? {});
      expect(metadataStr).not.toContain("secret-tool-name-leak");
      const descStr = String(call[1]?.description ?? "");
      expect(descStr).not.toContain("secret-tool-name-leak");
    }
  });

  it("does not record raw handler error messages in audit", async () => {
    const auditModule = await import("~/server/internal/audit");
    const auditLog = auditModule.default.log as ReturnType<typeof vi.fn>;
    auditLog.mockClear();

    const handler = vi
      .fn()
      .mockRejectedValue(new Error("database password is hunter2"));
    registry.register(makeTool({ handler }));

    await expect(
      registry.invoke(adminPrincipal, "test_tool", {}),
    ).rejects.toThrow("database password is hunter2");

    for (const call of auditLog.mock.calls) {
      const metadataStr = JSON.stringify(call[1]?.metadata ?? {});
      expect(metadataStr).not.toContain("hunter2");
      const descStr = String(call[1]?.description ?? "");
      expect(descStr).not.toContain("hunter2");
    }
  });
});
