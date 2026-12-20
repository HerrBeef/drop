import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.patch";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  settingsSet: vi.fn(),
  settingsGet: vi.fn(),
  getSettings: vi.fn(),
  deleteAsSystem: vi.fn(),
  applySettings: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/config/application-configuration", () => ({
  applicationSettings: {
    set: mocks.settingsSet,
    get: mocks.settingsGet,
    getSettings: mocks.getSettings,
  },
}));

vi.mock("~/server/internal/objects", () => ({
  default: { deleteAsSystem: mocks.deleteAsSystem },
}));

vi.mock("~/server/internal/ps3netsrv", () => ({
  ps3netsrvManager: { applySettings: mocks.applySettings },
}));

describe("PATCH /api/v1/admin/settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getSettings.mockResolvedValue({ serverName: "Updated" });
    mocks.settingsGet.mockResolvedValue(null);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      handler(
        makeEvent({ body: { store: { showGamePanelTextDecoration: true } } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("updates store settings", async () => {
    const result = await handler(
      makeEvent({ body: { store: { showGamePanelTextDecoration: false } } }),
    );

    expect(mocks.settingsSet).toHaveBeenCalledWith(
      "showGamePanelTextDecoration",
      false,
    );
    expect(result).toEqual({ serverName: "Updated" });
  });

  it("updates general settings (serverName)", async () => {
    await handler(
      makeEvent({
        body: {
          generalSettings: { serverName: "New Name", mLogoObjectId: null },
        },
      }),
    );

    expect(mocks.settingsSet).toHaveBeenCalledWith("serverName", "New Name");
  });

  it("deletes the old logo object when the logo changes", async () => {
    mocks.settingsGet.mockResolvedValue("old-logo-id");

    await handler(
      makeEvent({
        body: {
          generalSettings: { serverName: "X", mLogoObjectId: "new-logo-id" },
        },
      }),
    );

    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("old-logo-id");
    expect(mocks.settingsSet).toHaveBeenCalledWith(
      "mLogoObjectId",
      "new-logo-id",
    );
  });

  it("does not delete the logo when unchanged", async () => {
    mocks.settingsGet.mockResolvedValue("same-logo");

    await handler(
      makeEvent({
        body: {
          generalSettings: { serverName: "X", mLogoObjectId: "same-logo" },
        },
      }),
    );

    expect(mocks.deleteAsSystem).not.toHaveBeenCalled();
  });

  it("updates ps3netsrv settings and applies them", async () => {
    await handler(
      makeEvent({
        body: {
          ps3netsrv: { enabled: true, bindAddress: "0.0.0.0", port: 38008 },
        },
      }),
    );

    expect(mocks.settingsSet).toHaveBeenCalledWith("ps3netsrvEnabled", true);
    expect(mocks.settingsSet).toHaveBeenCalledWith(
      "ps3netsrvBindAddress",
      "0.0.0.0",
    );
    expect(mocks.settingsSet).toHaveBeenCalledWith("ps3netsrvPort", 38008);
    expect(mocks.applySettings).toHaveBeenCalled();
  });

  it("rejects an invalid ps3netsrv port with 400", async () => {
    await expect(
      handler(
        makeEvent({
          body: {
            ps3netsrv: { enabled: true, bindAddress: "0.0.0.0", port: 70000 },
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.applySettings).not.toHaveBeenCalled();
  });

  it("rejects an empty ps3netsrv bind address with 400", async () => {
    await expect(
      handler(
        makeEvent({
          body: {
            ps3netsrv: { enabled: true, bindAddress: "   ", port: 38008 },
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
