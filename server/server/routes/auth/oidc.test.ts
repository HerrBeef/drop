import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./oidc.get";

const mocks = vi.hoisted(() => ({
  getAuthProviders: vi.fn(),
  generateAuthSession: vi.fn(),
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
}));

describe("GET /routes/auth/oidc", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to sign-in when OIDC is not enabled", async () => {
    mocks.getAuthProviders.mockReturnValue({});

    const event = makeEvent({ path: "/auth/oidc" });
    await handler(event);

    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe("/auth/signin");
  });

  it("preserves the redirect parameter when OIDC is disabled", async () => {
    mocks.getAuthProviders.mockReturnValue({});

    const event = makeEvent({ path: "/auth/oidc?redirect=/library" });
    await handler(event);

    expect(getResHeader(event, "location")).toBe(
      `/auth/signin?redirect=${encodeURIComponent("/library")}`,
    );
  });

  it("redirects to the provider authorization URL when enabled", async () => {
    mocks.getAuthProviders.mockReturnValue({
      OpenID: { generateAuthSession: mocks.generateAuthSession },
    });
    mocks.generateAuthSession.mockReturnValue({
      redirectUrl: "https://idp.example/authorize?state=abc",
    });

    const event = makeEvent({ path: "/auth/oidc?redirect=/library" });
    await handler(event);

    expect(mocks.generateAuthSession).toHaveBeenCalledWith({
      redirect: "/library",
    });
    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe(
      "https://idp.example/authorize?state=abc",
    );
  });

  it("passes an undefined redirect when none is given", async () => {
    mocks.getAuthProviders.mockReturnValue({
      OpenID: { generateAuthSession: mocks.generateAuthSession },
    });
    mocks.generateAuthSession.mockReturnValue({
      redirectUrl: "https://idp.example/authorize",
    });

    const event = makeEvent({ path: "/auth/oidc" });
    await handler(event);

    expect(mocks.generateAuthSession).toHaveBeenCalledWith({
      redirect: undefined,
    });
  });
});
