import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./callback.get";

const mocks = vi.hoisted(() => ({
  getAuthProviders: vi.fn(),
  authorize: vi.fn(),
  signin: vi.fn(),
  cacheUserSessions: vi.fn(),
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
}));

vi.mock("~/server/internal/session", () => ({
  default: { signin: mocks.signin },
}));

vi.mock("~/server/internal/userstats", () => ({
  default: { cacheUserSessions: mocks.cacheUserSessions },
}));

describe("GET /api/v1/auth/oidc/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthProviders.mockReturnValue({
      OpenID: { authorize: mocks.authorize },
    });
    mocks.cacheUserSessions.mockResolvedValue(undefined);
  });

  it("redirects to sign-in when OIDC is not enabled", async () => {
    mocks.getAuthProviders.mockReturnValue({});

    const event = makeEvent({ path: "/callback?code=c&state=s" });
    await handler(event);

    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe("/auth/signin");
  });

  it("rejects with 400 when the code is missing", async () => {
    await expect(
      handler(makeEvent({ path: "/callback?state=s" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the state is missing", async () => {
    await expect(
      handler(makeEvent({ path: "/callback?code=c" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 403 when authorization fails", async () => {
    mocks.authorize.mockResolvedValue("invalid state");

    await expect(
      handler(makeEvent({ path: "/callback?code=c&state=s" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 500 when the session cannot be set", async () => {
    mocks.authorize.mockResolvedValue({
      claims: { iss: "https://idp.example" },
      user: { id: "user-1" },
      options: {},
    });
    mocks.signin.mockResolvedValue("fail");

    await expect(
      handler(makeEvent({ path: "/callback?code=c&state=s" })),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  it("redirects to MFA when the user requires 2fa", async () => {
    mocks.authorize.mockResolvedValue({
      claims: { iss: "https://idp.example" },
      user: { id: "user-1" },
      options: { redirect: "/library" },
    });
    mocks.signin.mockResolvedValue("2fa");

    const event = makeEvent({ path: "/callback?code=c&state=s" });
    await handler(event);

    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe(
      `/auth/mfa?redirect=${encodeURIComponent("/library")}`,
    );
  });

  it("signs in with OIDC session data and redirects", async () => {
    mocks.authorize.mockResolvedValue({
      claims: {
        iss: "https://idp.example",
        sub: "subject-1",
        sid: "session-1",
        refreshToken: "refresh",
        accessTokenExpiry: 3600,
      },
      user: { id: "user-1" },
      options: { redirect: "/library" },
    });
    mocks.signin.mockResolvedValue("ok");

    const event = makeEvent({ path: "/callback?code=c&state=s" });
    await handler(event);

    expect(mocks.signin).toHaveBeenCalledWith(expect.anything(), "user-1", {
      rememberMe: true,
      oidc: {
        iss: "https://idp.example",
        sub: "subject-1",
        sid: "session-1",
        refreshToken: "refresh",
        accessTokenExpiry: 3600,
      },
    });
    expect(mocks.cacheUserSessions).toHaveBeenCalled();
    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe("/library");
  });

  it("redirects to the root when no redirect option is given", async () => {
    mocks.authorize.mockResolvedValue({
      claims: { iss: "https://idp.example" },
      user: { id: "user-1" },
      options: {},
    });
    mocks.signin.mockResolvedValue("ok");

    const event = makeEvent({ path: "/callback?code=c&state=s" });
    await handler(event);

    expect(getResHeader(event, "location")).toBe("/");
  });
});
