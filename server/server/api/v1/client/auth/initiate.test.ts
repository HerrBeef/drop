import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./initiate.post";

const mocks = vi.hoisted(() => ({
  initiate: vi.fn(),
  validateCapabilityConfiguration: vi.fn(),
  parsePlatform: vi.fn(),
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: { initiate: mocks.initiate },
  AuthMode: { Callback: "callback", Code: "code" },
}));

vi.mock("~/server/internal/clients/capabilities", () => ({
  default: {
    validateCapabilityConfiguration: mocks.validateCapabilityConfiguration,
  },
  validCapabilities: ["peerAPI", "userStatus", "cloudSaves", "trackPlaytime"],
}));

vi.mock("~/server/internal/utils/parseplatform", () => ({
  parsePlatform: mocks.parsePlatform,
}));

describe("POST /api/v1/client/auth/initiate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.parsePlatform.mockImplementation((p: string) => {
      const platforms: Record<string, string> = {
        linux: "Linux",
        windows: "Windows",
        mac: "macOS",
        macos: "macOS",
      };
      return platforms[p.toLowerCase()];
    });
    mocks.validateCapabilityConfiguration.mockReturnValue(true);
  });

  const validBody = {
    name: "My PC",
    platform: "windows",
    capabilities: {},
  };

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      handler(makeEvent({ body: { name: "My PC" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an unsupported platform", async () => {
    mocks.parsePlatform.mockReturnValue(undefined);
    await expect(
      handler(makeEvent({ body: { ...validBody, platform: "templeos" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for unknown capabilities", async () => {
    await expect(
      handler(
        makeEvent({
          body: { ...validBody, capabilities: { bogus: {} } },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for invalid capability configurations", async () => {
    mocks.validateCapabilityConfiguration.mockReturnValue(false);
    await expect(
      handler(
        makeEvent({
          body: { ...validBody, capabilities: { cloudSaves: {} } },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("initiates client auth with default callback mode", async () => {
    const initiated = { id: "c1", mode: "callback" };
    mocks.initiate.mockResolvedValue(initiated);

    const result = await handler(makeEvent({ body: validBody }));

    expect(result).toEqual(initiated);
    expect(mocks.initiate).toHaveBeenCalledWith({
      name: "My PC",
      platform: "Windows",
      capabilities: {},
      mode: "callback",
    });
  });

  it("matches capability names case-insensitively", async () => {
    mocks.initiate.mockResolvedValue({ id: "c1" });

    await handler(
      makeEvent({
        body: {
          ...validBody,
          platform: "linux",
          capabilities: { CLOUDSAVES: { slot: 1 } },
          mode: "code",
        },
      }),
    );

    expect(mocks.initiate).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: "Linux",
        capabilities: { cloudSaves: { slot: 1 } },
        mode: "code",
      }),
    );
  });
});
