import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./logout.post";

const mocks = vi.hoisted(() => ({
  getAuthProviders: vi.fn(),
  handleLogout: vi.fn(),
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
}));

describe("POST /api/v1/auth/oidc/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthProviders.mockReturnValue({
      OpenID: { handleLogout: mocks.handleLogout },
    });
  });

  it("sets a no-store cache header", async () => {
    mocks.handleLogout.mockResolvedValue(true);
    const event = makeEvent({ body: { logout_token: "token" } });
    await handler(event);
    expect(getResHeader(event, "Cache-Control")).toBe("no-store");
  });

  it("rejects with 400 when OIDC is not enabled", async () => {
    mocks.getAuthProviders.mockReturnValue({});
    await expect(
      handler(makeEvent({ body: { logout_token: "token" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the logout token is missing", async () => {
    await expect(handler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 when the logout token is invalid", async () => {
    mocks.handleLogout.mockResolvedValue(false);
    await expect(
      handler(makeEvent({ body: { logout_token: "bad" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns success for a valid logout notification", async () => {
    mocks.handleLogout.mockResolvedValue(true);

    const result = await handler(
      makeEvent({ body: { logout_token: "valid-token" } }),
    );

    expect(result).toEqual({ success: true });
    expect(mocks.handleLogout).toHaveBeenCalledWith("valid-token");
  });
});
