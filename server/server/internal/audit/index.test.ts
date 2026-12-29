import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { H3Event } from "h3";
import { AuditEvent } from "./events";

const mocks = vi.hoisted(() => ({
  createMany: vi.fn(),
  loggerError: vi.fn(),
  getRequestIP: vi.fn(),
  getUserIdACL: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: { auditLogEntry: { createMany: mocks.createMany } },
}));

vi.mock("../logging", () => ({
  logger: { error: mocks.loggerError },
}));

vi.mock("h3", () => ({
  getRequestIP: mocks.getRequestIP,
}));

vi.mock("../acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

describe("auditHandler", () => {
  let auditHandler: (typeof import("."))["default"];

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.clearAllMocks();
    mocks.createMany.mockResolvedValue({ count: 0 });
    mocks.getRequestIP.mockReturnValue("192.0.2.10");
    mocks.getUserIdACL.mockResolvedValue("user-1");
    ({ default: auditHandler } = await import("."));
  });

  afterEach(async () => {
    await auditHandler.close();
    vi.useRealTimers();
  });

  it("does not write when the buffer is empty", async () => {
    await auditHandler.flush();

    expect(mocks.createMany).not.toHaveBeenCalled();
  });

  it("flushes buffered entries with defaults and metadata", async () => {
    auditHandler.log(AuditEvent.AuthSignin, {
      description: "Signed in",
      metadata: { method: "password" },
      userId: null,
    });

    await auditHandler.flush();

    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    const data = mocks.createMany.mock.calls[0][0].data;
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      eventName: "auth:signin",
      description: "Signed in",
      metadata: { method: "password" },
      success: true,
      userId: undefined,
      ipAddress: undefined,
    });
    expect(data[0].createdAt).toBeInstanceOf(Date);
  });

  it("preserves an explicit failure and request metadata", async () => {
    auditHandler.log(AuditEvent.AdminGameDeleted, {
      description: "Deleted game",
      success: false,
      userId: "admin-1",
      ipAddress: "198.51.100.2",
    });

    await auditHandler.flush();

    expect(mocks.createMany.mock.calls[0][0].data[0]).toMatchObject({
      success: false,
      userId: "admin-1",
      ipAddress: "198.51.100.2",
    });
  });

  it("flushes automatically when the buffer reaches 100 entries", async () => {
    for (let index = 0; index < 100; index++) {
      auditHandler.log(AuditEvent.AuthSignin, {
        description: `Event ${index}`,
      });
    }

    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    expect(mocks.createMany.mock.calls[0][0].data).toHaveLength(100);
    await Promise.resolve();
  });

  it("flushes on the five-second interval", async () => {
    auditHandler.log(AuditEvent.AuthSignout, { description: "Signed out" });

    await vi.advanceTimersByTimeAsync(4_999);
    expect(mocks.createMany).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });

  it("requeues entries after a failed write and retries them", async () => {
    mocks.createMany
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValueOnce({ count: 1 });
    auditHandler.log(AuditEvent.RegistrationRegister, {
      description: "Registered",
    });

    await auditHandler.flush();
    expect(mocks.loggerError).toHaveBeenCalledWith(
      expect.any(Error),
      "failed to write audit log batch, will retry",
    );

    await auditHandler.flush();

    expect(mocks.createMany).toHaveBeenCalledTimes(2);
    expect(mocks.createMany.mock.calls[1][0].data).toHaveLength(1);
  });

  it("does not run concurrent flushes", async () => {
    let resolveWrite!: (value: { count: number }) => void;
    mocks.createMany.mockImplementation(
      () =>
        new Promise<{ count: number }>((resolve) => {
          resolveWrite = resolve;
        }),
    );
    auditHandler.log(AuditEvent.AuthSignin, { description: "Signed in" });

    const first = auditHandler.flush();
    const second = auditHandler.flush();

    expect(mocks.createMany).toHaveBeenCalledTimes(1);
    resolveWrite({ count: 1 });
    await Promise.all([first, second]);
  });

  it("flushes remaining entries when closed", async () => {
    auditHandler.log(AuditEvent.AuthSignin, { description: "Signed in" });

    await auditHandler.close();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(mocks.createMany).toHaveBeenCalledTimes(1);
  });

  it("derives user and IP address from the request", async () => {
    const event = {} as H3Event;

    await auditHandler.logFromRequest(event, AuditEvent.AuthSignin, {
      description: "Signed in",
    });
    await auditHandler.flush();

    expect(mocks.getUserIdACL).toHaveBeenCalledWith(event, []);
    expect(mocks.getRequestIP).toHaveBeenCalledWith(event, {
      xForwardedFor: true,
    });
    expect(mocks.createMany.mock.calls[0][0].data[0]).toMatchObject({
      userId: "user-1",
      ipAddress: "192.0.2.10",
    });
  });

  it("uses an explicitly supplied userId without calling the ACL manager", async () => {
    await auditHandler.logFromRequest(
      {} as H3Event,
      AuditEvent.AdminSettingsSave,
      { description: "Saved settings", userId: "admin-2" },
    );
    await auditHandler.flush();

    expect(mocks.getUserIdACL).not.toHaveBeenCalled();
    expect(mocks.createMany.mock.calls[0][0].data[0].userId).toBe("admin-2");
  });

  it("continues when request context extraction fails", async () => {
    mocks.getUserIdACL.mockRejectedValue(new Error("no ACL context"));
    mocks.getRequestIP.mockImplementation(() => {
      throw new Error("no IP context");
    });

    await expect(
      auditHandler.logFromRequest({} as H3Event, AuditEvent.AuthSignin, {
        description: "Signed in",
      }),
    ).resolves.toBeUndefined();
    await auditHandler.flush();

    expect(mocks.createMany.mock.calls[0][0].data[0]).toMatchObject({
      userId: undefined,
      ipAddress: undefined,
    });
  });
});

describe("AuditEvent", () => {
  it("uses unique colon-delimited event names", () => {
    const events = Object.values(AuditEvent);

    expect(new Set(events).size).toBe(events.length);
    for (const event of events) {
      expect(event).toMatch(/^[a-z0-9]+(?::[a-z0-9-]+)+$/);
    }
  });
});
