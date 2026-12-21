import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getEnabledAuthProviders: vi.fn(),
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getEnabledAuthProviders: mocks.getEnabledAuthProviders },
}));

describe("GET /api/v1/auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("returns enabled auth providers without authentication", async () => {
    mocks.getEnabledAuthProviders.mockReturnValue(["Simple"]);

    const result = await handler(makeEvent({}));

    expect(result.enabledAuthProviders).toEqual(["Simple"]);
  });

  it("includes the OIDC provider name when configured", async () => {
    vi.stubEnv("OIDC_PROVIDER_NAME", "Authentik");
    mocks.getEnabledAuthProviders.mockReturnValue(["OpenID"]);

    const result = await handler(makeEvent({}));

    expect(result.oidcProviderName).toBe("Authentik");
  });

  it("omits the OIDC provider name when not configured", async () => {
    mocks.getEnabledAuthProviders.mockReturnValue(["Simple"]);

    const result = await handler(makeEvent({}));

    expect(result.oidcProviderName).toBeUndefined();
  });
});
