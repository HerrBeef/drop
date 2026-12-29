import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  create: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    applicationSettings: {
      count: mocks.count,
      create: mocks.create,
      findFirst: mocks.findFirst,
    },
  },
}));

function makeSettings(overrides: Record<string, unknown> = {}) {
  return {
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    metadataProviders: [],
    saveSlotCountLimit: 5,
    saveSlotSizeLimit: 10,
    saveSlotHistoryLimit: 3,
    showGamePanelTextDecoration: true,
    serverName: "Headwater",
    mLogoObjectId: null,
    ps3netsrvEnabled: false,
    ps3netsrvBindAddress: "127.0.0.1",
    ps3netsrvPort: 38008,
    auditLogCleanupEnabled: true,
    auditLogRetentionDays: 30,
    auditLogCleanupIntervalHours: 24,
    ...overrides,
  };
}

describe("applicationSettings", () => {
  let applicationSettings: (typeof import("./application-configuration"))["applicationSettings"];

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.count.mockResolvedValue(1);
    mocks.findFirst.mockResolvedValue(makeSettings());
    mocks.create.mockImplementation(
      (input: { data: Record<string, unknown> }) =>
        Promise.resolve(makeSettings(input.data)),
    );
    ({ applicationSettings } = await import("./application-configuration"));
  });

  it("loads the latest existing configuration", async () => {
    mocks.findFirst.mockResolvedValue(makeSettings({ serverName: "Existing" }));

    await expect(applicationSettings.get("serverName")).resolves.toBe(
      "Existing",
    );
    expect(mocks.count).toHaveBeenCalledWith({});
    expect(mocks.findFirst).toHaveBeenCalledWith({
      orderBy: { timestamp: "desc" },
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("creates the initial configuration when none exists", async () => {
    mocks.count.mockResolvedValue(0);

    await expect(applicationSettings.get("serverName")).resolves.toBe(
      "Headwater",
    );
    expect(mocks.create).toHaveBeenCalledWith({
      data: { metadataProviders: [] },
    });
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("shares initialization between concurrent callers", async () => {
    let resolveCount!: (value: number) => void;
    mocks.count.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolveCount = resolve;
        }),
    );

    const first = applicationSettings.get("serverName");
    const second = applicationSettings.get("serverName");

    expect(mocks.count).toHaveBeenCalledTimes(1);
    resolveCount(1);
    await expect(first).resolves.toBe("Headwater");
    await expect(second).resolves.toBe("Headwater");
    expect(mocks.count).toHaveBeenCalledTimes(1);
  });

  it("retries initialization after a failure", async () => {
    mocks.count
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValueOnce(1);

    await expect(applicationSettings.get("serverName")).rejects.toThrow(
      "database unavailable",
    );
    await expect(applicationSettings.get("serverName")).resolves.toBe(
      "Headwater",
    );
    expect(mocks.count).toHaveBeenCalledTimes(2);
  });

  it("throws when pulling an empty configuration table", async () => {
    mocks.findFirst.mockResolvedValue(null);

    await expect(applicationSettings.pullConfiguration()).rejects.toThrow(
      "No application configuration to pull",
    );
  });

  it("does not save an unchanged value", async () => {
    await applicationSettings.set("serverName", "Headwater");

    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("saves a changed value as a new row without a timestamp", async () => {
    await applicationSettings.set("serverName", "Updated");

    expect(mocks.create).toHaveBeenCalledTimes(1);
    const saved = mocks.create.mock.calls[0][0].data as Record<string, unknown>;
    expect(saved.serverName).toBe("Updated");
    expect(saved).not.toHaveProperty("timestamp");
    await expect(applicationSettings.get("serverName")).resolves.toBe(
      "Updated",
    );
  });

  it("maps application settings to the public settings shape", async () => {
    mocks.findFirst.mockResolvedValue(
      makeSettings({
        showGamePanelTextDecoration: false,
        serverName: "Game Server",
        mLogoObjectId: "logo-1",
        ps3netsrvEnabled: true,
        ps3netsrvBindAddress: "0.0.0.0",
        ps3netsrvPort: 40000,
        auditLogCleanupEnabled: false,
        auditLogRetentionDays: 14,
        auditLogCleanupIntervalHours: 12,
      }),
    );

    await expect(applicationSettings.getSettings()).resolves.toEqual({
      store: { showGamePanelTextDecoration: false },
      generalSettings: { serverName: "Game Server", mLogoObjectId: "logo-1" },
      ps3netsrv: {
        enabled: true,
        bindAddress: "0.0.0.0",
        port: 40000,
      },
      auditLogs: {
        cleanupEnabled: false,
        retentionDays: 14,
        cleanupIntervalHours: 12,
      },
    });
  });
});
