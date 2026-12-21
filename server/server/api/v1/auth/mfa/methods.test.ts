import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import totpHandler from "./totp.post";
import webauthnStartHandler from "./webauthn/start.post";
import webauthnFinishHandler from "./webauthn/finish.post";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  mfa: vi.fn(),
  setSessionDataKey: vi.fn(),
  getSessionDataKey: vi.fn(),
  deleteSessionDataKey: vi.fn(),
  linkedMFAMecFindUnique: vi.fn(),
  linkedMFAMecUpdate: vi.fn(),
  totp: vi.fn(),
  dropDecodeArrayBase64: vi.fn(),
  generateAuthenticationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
  getRpId: vi.fn(),
  getExternalUrl: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    getSession: mocks.getSession,
    mfa: mocks.mfa,
    setSessionDataKey: mocks.setSessionDataKey,
    getSessionDataKey: mocks.getSessionDataKey,
    deleteSessionDataKey: mocks.deleteSessionDataKey,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    linkedMFAMec: {
      findUnique: mocks.linkedMFAMecFindUnique,
      update: mocks.linkedMFAMecUpdate,
    },
  },
}));

vi.mock("~/prisma/client/client", () => ({
  MFAMec: { WebAuthn: "WebAuthn", TOTP: "TOTP" },
}));

vi.mock("~/prisma/client/enums", () => ({
  MFAMec: { WebAuthn: "WebAuthn", TOTP: "TOTP" },
}));

vi.mock("otp-io", () => ({
  totp: mocks.totp,
  SecretKey: class SecretKey {
    constructor(public bytes: unknown) {}
  },
}));

vi.mock("otp-io/crypto-web", () => ({
  hmac: vi.fn(),
}));

vi.mock("~/server/internal/auth/totp", () => ({
  dropDecodeArrayBase64: mocks.dropDecodeArrayBase64,
}));

vi.mock("~/server/internal/auth/webauthn", () => ({
  getRpId: mocks.getRpId,
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

vi.mock("@simplewebauthn/server", () => ({
  generateAuthenticationOptions: mocks.generateAuthenticationOptions,
  verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
}));

const authenticatedSession = {
  authenticated: { level: 1, userId: "user-1" },
};

describe("auth MFA completion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue(authenticatedSession);
    mocks.getRpId.mockResolvedValue("drop.example");
    mocks.getExternalUrl.mockResolvedValue("https://drop.example");
  });

  describe("POST /api/v1/auth/mfa/totp", () => {
    it("rejects with 403 when not signed in", async () => {
      mocks.getSession.mockResolvedValue(null);
      await expect(
        totpHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 403 when the session level is 0", async () => {
      mocks.getSession.mockResolvedValue({
        authenticated: { level: 0, userId: "user-1" },
      });
      await expect(
        totpHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when TOTP is not enabled", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      await expect(
        totpHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 403 for an invalid code", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        credentials: { secret: "encoded" },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(20));
      mocks.totp.mockResolvedValue("654321");

      await expect(
        totpHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.mfa).not.toHaveBeenCalled();
    });

    it("elevates the session for a valid code", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        credentials: { secret: "encoded" },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(20));
      mocks.totp.mockResolvedValue("123456");
      mocks.mfa.mockResolvedValue(undefined);

      const result = await totpHandler(makeEvent({ body: { code: "123456" } }));

      expect(result).toEqual({});
      expect(mocks.mfa).toHaveBeenCalledWith(expect.anything(), 10);
    });
  });

  describe("POST /api/v1/auth/mfa/webauthn/start", () => {
    it("rejects with 403 when not signed in", async () => {
      mocks.getSession.mockResolvedValue(null);
      await expect(webauthnStartHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("rejects with 400 when WebAuthn is not enabled", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      await expect(webauthnStartHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("returns authentication options for the registered passkeys", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        credentials: {
          passkeys: [{ id: "cred1", transports: ["internal"] }],
        },
      });
      const options = { challenge: "c" };
      mocks.generateAuthenticationOptions.mockResolvedValue(options);
      mocks.setSessionDataKey.mockResolvedValue(true);

      const result = await webauthnStartHandler(makeEvent({}));

      expect(result).toEqual(options);
      expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith(
        expect.objectContaining({
          rpID: "drop.example",
          allowCredentials: [{ id: "cred1", transports: ["internal"] }],
        }),
      );
    });
  });

  describe("POST /api/v1/auth/mfa/webauthn/finish", () => {
    const startSession = () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c" }),
      );
    };

    it("rejects with 400 when the credential id is missing", async () => {
      await expect(
        webauthnFinishHandler(makeEvent({ body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when WebAuthn was not started", async () => {
      mocks.getSessionDataKey.mockResolvedValue(null);
      await expect(
        webauthnFinishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 for an unknown credential id", async () => {
      startSession();
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        credentials: { passkeys: [{ id: "other" }] },
      });

      await expect(
        webauthnFinishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 403 when verification fails", async () => {
      startSession();
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        credentials: {
          passkeys: [{ id: "cred1", publicKey: "encoded", counter: 1 }],
        },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(32));
      mocks.verifyAuthenticationResponse.mockResolvedValue({
        verified: false,
      });

      await expect(
        webauthnFinishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("updates the counter and elevates the session on success", async () => {
      startSession();
      const mec = {
        credentials: {
          passkeys: [{ id: "cred1", publicKey: "encoded", counter: 1 }],
        },
      };
      mocks.linkedMFAMecFindUnique.mockResolvedValue(mec);
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(32));
      mocks.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 42 },
      });
      mocks.linkedMFAMecUpdate.mockResolvedValue({});
      mocks.mfa.mockResolvedValue(undefined);

      const result = await webauthnFinishHandler(
        makeEvent({ body: { id: "cred1" } }),
      );

      expect(result).toEqual({});
      expect(
        (mec.credentials.passkeys as Array<{ counter: number }>)[0].counter,
      ).toBe(42);
      expect(mocks.linkedMFAMecUpdate).toHaveBeenCalled();
      expect(mocks.mfa).toHaveBeenCalledWith(expect.anything(), 10);
    });
  });
});
