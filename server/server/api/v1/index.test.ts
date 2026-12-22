import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  settingsGet: vi.fn(),
  getHeadwaterVersion: vi.fn(),
  getGitRef: vi.fn(),
  getExternalUrl: vi.fn(),
}));

vi.mock("~/server/internal/config/application-configuration", () => ({
  applicationSettings: { get: mocks.settingsGet },
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: {
    getHeadwaterVersion: mocks.getHeadwaterVersion,
    getGitRef: mocks.getGitRef,
    getExternalUrl: mocks.getExternalUrl,
  },
}));

describe("GET /api/v1 (root)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getHeadwaterVersion.mockReturnValue("0.4.0");
    mocks.getGitRef.mockReturnValue("abc123");
    mocks.getExternalUrl.mockReturnValue("https://example.com");
    const settingsMap: Record<string, string> = {
      serverName: "My Server",
      mLogoObjectId: "logo-1",
    };
    mocks.settingsGet.mockImplementation((key: string) =>
      Promise.resolve(settingsMap[key]),
    );
  });

  it("returns server info without requiring authentication", async () => {
    const result = await handler(makeEvent({}));

    expect(result).toEqual({
      appName: "Headwater",
      version: "0.4.0",
      gitRef: "#abc123",
      external: "https://example.com",
      serverName: "My Server",
      mLogoObjectId: "logo-1",
    });
  });
});
