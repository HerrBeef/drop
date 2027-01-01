import { describe, it, expect, beforeEach, vi } from "vitest";
import { accountService } from "./account";

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  sessionFindMany: vi.fn(),
  clientFindMany: vi.fn(),
  auditLogEntryCount: vi.fn(),
  auditLogEntryFindMany: vi.fn(),
  notificationCount: vi.fn(),
  notificationFindMany: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: { findUnique: mocks.userFindUnique },
    session: { findMany: mocks.sessionFindMany },
    client: { findMany: mocks.clientFindMany },
    auditLogEntry: {
      count: mocks.auditLogEntryCount,
      findMany: mocks.auditLogEntryFindMany,
    },
    notification: {
      count: mocks.notificationCount,
      findMany: mocks.notificationFindMany,
    },
  },
}));

describe("accountService.getOwnProfile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the user's own profile", async () => {
    mocks.userFindUnique.mockResolvedValue({
      id: "user-1",
      username: "testuser",
      displayName: "Test User",
      email: "test@example.com",
      admin: false,
      profilePictureObjectId: "obj-1",
    });

    const result = await accountService.getOwnProfile("user-1");
    expect(result?.username).toBe("testuser");
    expect(mocks.userFindUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: expect.any(Object),
    });
  });

  it("returns undefined for nonexistent users", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    const result = await accountService.getOwnProfile("nonexistent");
    expect(result).toBeUndefined();
  });
});

describe("accountService.getOwnSessions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns minimized session DTOs without raw tokens", async () => {
    mocks.sessionFindMany.mockResolvedValue([
      {
        token: "super-secret-session-token-12345",
        expiresAt: new Date("2026-02-01T00:00:00Z"),
        data: { userId: "user-1" },
      },
    ]);

    const result = await accountService.getOwnSessions("user-1");

    expect(result).toHaveLength(1);
    // Only a truncated hint, never the full token
    expect(result[0].tokenHint).toBe("super-se");
    expect(result[0].tokenHint).not.toBe("super-secret-session-token-12345");
    expect(result[0]).not.toHaveProperty("data");
    expect(result[0]).not.toHaveProperty("token");
  });
});

describe("accountService.getOwnClients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns minimized client DTOs", async () => {
    mocks.clientFindMany.mockResolvedValue([
      {
        id: "client-1",
        userId: "user-1",
        name: "My PC",
        platform: "Windows",
        capabilities: ["CloudSaves"],
        lastConnected: new Date("2026-01-15T00:00:00Z"),
      },
    ]);

    const result = await accountService.getOwnClients("user-1");

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("client-1");
    expect(result[0].name).toBe("My PC");
    // Should not expose userId or other internal fields
    expect(result[0]).not.toHaveProperty("userId");
  });
});

describe("accountService.getOwnAuditLog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns only the authenticated user's audit entries", async () => {
    mocks.auditLogEntryCount.mockResolvedValue(1);
    mocks.auditLogEntryFindMany.mockResolvedValue([
      {
        id: "audit-1",
        eventName: "auth:signin",
        description: "Signed in",
        metadata: null,
        success: true,
        createdAt: new Date(),
        userId: "user-1",
      },
    ]);

    const result = await accountService.getOwnAuditLog("user-1");

    expect(result.entries).toHaveLength(1);
    expect(mocks.auditLogEntryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: "user-1" }),
      }),
    );
  });
});
