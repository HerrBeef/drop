import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  getSettings: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

vi.mock("~/server/internal/config/application-configuration", () => ({
  applicationSettings: { getSettings: mocks.getSettings },
}));

describe("GET /api/v1/settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.getSettings).not.toHaveBeenCalled();
  });

  it("returns the application settings", async () => {
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
    const settings = { serverName: "My Server", saveSlotCountLimit: 5 };
    mocks.getSettings.mockResolvedValue(settings);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(settings);
  });
});
