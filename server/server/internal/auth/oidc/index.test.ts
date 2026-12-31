import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OIDCManager } from ".";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.stubGlobal("$fetch", mocks.fetch);

vi.mock("../../config/sys-conf", () => ({
  systemConfig: {
    shouldOidcRequireHttps: () => true,
    shouldOidcUsePkce: () => true,
    getExternalUrl: () => "https://headwater.example/",
  },
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("../../objects", () => ({
  default: { createFromSource: vi.fn() },
}));

vi.mock("../../session", () => ({
  default: { searchSessions: vi.fn(), signoutByToken: vi.fn() },
}));

vi.mock("../../db/database", () => ({ default: {} }));

const envKeys = [
  "OIDC_WELLKNOWN",
  "OIDC_SCOPES",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_REGISTRATION_TOKEN",
] as const;
const originalEnv = Object.fromEntries(
  envKeys.map((key) => [key, process.env[key]]),
);

const wellKnown = {
  issuer: "https://idp.example/",
  authorization_endpoint: "https://idp.example/authorize",
  token_endpoint: "https://idp.example/token",
  userinfo_endpoint: "https://idp.example/userinfo",
  jwks_uri: "https://idp.example/jwks",
  scopes_supported: ["openid", "profile"],
  registration_endpoint: "https://idp.example/register",
};

describe("OIDCManager.create", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OIDC_WELLKNOWN =
      "https://idp.example/.well-known/openid-configuration";
    process.env.OIDC_SCOPES = "openid,profile";
    delete process.env.OIDC_CLIENT_ID;
    delete process.env.OIDC_CLIENT_SECRET;
    delete process.env.OIDC_REGISTRATION_TOKEN;
    mocks.fetch.mockResolvedValueOnce(wellKnown);
  });

  afterEach(() => {
    for (const key of envKeys) {
      const value = originalEnv[key];
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
  });

  it("registers a client when discovery advertises DCR and a token is configured", async () => {
    process.env.OIDC_REGISTRATION_TOKEN = "registration-token";
    mocks.fetch.mockResolvedValueOnce({
      client_id: "generated-client",
      client_secret: "generated-secret",
      token_endpoint_auth_method: "client_secret_post",
    });

    const manager = await OIDCManager.create();

    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(mocks.fetch).toHaveBeenNthCalledWith(
      2,
      "https://idp.example/register",
      {
        method: "POST",
        headers: { Authorization: "Bearer registration-token" },
        body: {
          client_name: "Headwater",
          redirect_uris: [
            "https://headwater.example/api/v1/auth/oidc/callback",
          ],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "client_secret_post",
        },
      },
    );

    const authUrl = new URL(manager.generateAuthSession().redirectUrl);
    expect(authUrl.searchParams.get("client_id")).toBe("generated-client");
    expect(authUrl.searchParams.get("redirect_uri")).toBe(
      "https://headwater.example/api/v1/auth/oidc/callback",
    );
  });

  it("keeps using explicitly configured client credentials", async () => {
    process.env.OIDC_CLIENT_ID = "configured-client";
    process.env.OIDC_CLIENT_SECRET = "configured-secret";

    const manager = await OIDCManager.create();

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    const authUrl = new URL(manager.generateAuthSession().redirectUrl);
    expect(authUrl.searchParams.get("client_id")).toBe("configured-client");
  });

  it("rejects when credentials and dynamic registration are not configured", async () => {
    await expect(OIDCManager.create()).rejects.toThrow(
      "Missing client ID or secret for OIDC",
    );
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects partial client credential configuration", async () => {
    process.env.OIDC_CLIENT_ID = "configured-client";

    await expect(OIDCManager.create()).rejects.toThrow(
      "OIDC_CLIENT_ID and OIDC_CLIENT_SECRET must be provided together",
    );
  });

  it("rejects registration responses that require a different token auth method", async () => {
    process.env.OIDC_REGISTRATION_TOKEN = "registration-token";
    mocks.fetch.mockResolvedValueOnce({
      client_id: "generated-client",
      client_secret: "generated-secret",
      token_endpoint_auth_method: "client_secret_basic",
    });

    await expect(OIDCManager.create()).rejects.toThrow(
      "OIDC dynamic registration must use client_secret_post authentication",
    );
  });
});
