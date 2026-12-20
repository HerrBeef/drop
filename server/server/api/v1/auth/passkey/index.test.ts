import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import startHandler from "./start.post";
import finishHandler from "./finish.post";

const mocks = vi.hoisted(() => ({
  generateAuthenticationOptions: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
  getRpId: vi.fn(),
  getExternalUrl: vi.fn(),
  setSessionDataKey: vi.fn(),
  getSessionDataKey: vi.fn(),
  deleteSessionDataKey: vi.fn(),
  signin: vi.fn(),
  mfa: vi.fn(),
  linkedMFAMecFindFirst: vi.fn(),
  linkedMFAMecUpdate: vi.fn(),
  dropDecodeArrayBase64: vi.fn(),
}));

vi.mock("@simplewebauthn/server", () => ({
  generateAuthenticationOptions: mocks.generateAuthenticationOptions,
  verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
}));

vi.mock("~/server/internal/auth/webauthn", () => ({
  getRpId: mocks.getRpId,
}));

vi.mock("~/server/internal/auth/totp", () => ({
  dropDecodeArrayBase64: mocks.dropDecodeArrayBase64,
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    setSessionDataKey: mocks.setSessionDataKey,
    getSessionDataKey: mocks.getSessionDataKey,
    deleteSessionDataKey: mocks.deleteSessionDataKey,
    signin: mocks.signin,
    mfa: mocks.mfa,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    linkedMFAMec: {
      findFirst: mocks.linkedMFAMecFindFirst,
      update: mocks.linkedMFAMecUpdate,
    },
  },
}));

vi.mock("~/prisma/client/enums", () => ({
  MFAMec: { WebAuthn: "WebAuthn", TOTP: "TOTP" },
}));

describe("passkey sign-in", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRpId.mockResolvedValue("drop.example");
    mocks.getExternalUrl.mockResolvedValue("https://drop.example");
  });

  describe("POST /api/v1/auth/passkey/start", () => {
    it("returns authentication options and stores them in the session", async () => {
      const options = { challenge: "c" };
      mocks.generateAuthenticationOptions.mockResolvedValue(options);
      mocks.setSessionDataKey.mockResolvedValue(true);

      const result = await startHandler(makeEvent({}));

      expect(result).toEqual(options);
      expect(mocks.generateAuthenticationOptions).toHaveBeenCalledWith({
        rpID: "drop.example",
        allowCredentials: [],
      });
      expect(mocks.setSessionDataKey).toHaveBeenCalledWith(
        expect.anything(),
        "webauthn/options",
        JSON.stringify(options),
      );
    });

    it("rejects with 500 when the session key cannot be set", async () => {
      mocks.generateAuthenticationOptions.mockResolvedValue({});
      mocks.setSessionDataKey.mockResolvedValue(false);

      await expect(startHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 500,
      });
    });
  });

  describe("POST /api/v1/auth/passkey/finish", () => {
    it("rejects with 400 when the credential id is missing", async () => {
      await expect(
        finishHandler(makeEvent({ body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when passkey sign-in was not started", async () => {
      mocks.getSessionDataKey.mockResolvedValue(null);
      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when the passkey is not registered", async () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c" }),
      );
      mocks.linkedMFAMecFindFirst.mockResolvedValue(null);

      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("rejects with 403 when verification fails", async () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c" }),
      );
      mocks.linkedMFAMecFindFirst.mockResolvedValue({
        userId: "user-1",
        credentials: {
          passkeys: [{ id: "cred1", publicKey: "encoded", counter: 1 }],
        },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(32));
      mocks.verifyAuthenticationResponse.mockResolvedValue({
        verified: false,
      });

      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("signs the user in and elevates the session on success", async () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c" }),
      );
      const mec = {
        userId: "user-1",
        credentials: {
          passkeys: [{ id: "cred1", publicKey: "encoded", counter: 1 }],
        },
      };
      mocks.linkedMFAMecFindFirst.mockResolvedValue(mec);
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(32));
      mocks.verifyAuthenticationResponse.mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 7 },
      });
      mocks.linkedMFAMecUpdate.mockResolvedValue({});
      mocks.signin.mockResolvedValue(undefined);
      mocks.mfa.mockResolvedValue(undefined);

      const result = await finishHandler(makeEvent({ body: { id: "cred1" } }));

      expect(result).toEqual({});
      expect(mocks.signin).toHaveBeenCalledWith(expect.anything(), "user-1", {
        rememberMe: true,
      });
      expect(mocks.mfa).toHaveBeenCalledWith(expect.anything(), 10);
      expect(
        (mec.credentials.passkeys as Array<{ counter: number }>)[0].counter,
      ).toBe(7);
    });
  });
});
