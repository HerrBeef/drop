import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import startHandler from "./start.post";
import finishHandler from "./finish.post";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  allowUserSuperlevel: vi.fn(),
  userFindUnique: vi.fn(),
  linkedMFAMecFindUnique: vi.fn(),
  linkedMFAMecCreate: vi.fn(),
  linkedMFAMecUpdate: vi.fn(),
  generateRegistrationOptions: vi.fn(),
  verifyRegistrationResponse: vi.fn(),
  getRpId: vi.fn(),
  getExternalUrl: vi.fn(),
  setSessionDataKey: vi.fn(),
  getSessionDataKey: vi.fn(),
  deleteSessionDataKey: vi.fn(),
  dropEncodeArrayBase64: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowUserSuperlevel: mocks.allowUserSuperlevel },
  aclManager: { allowUserSuperlevel: mocks.allowUserSuperlevel },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: { findUnique: mocks.userFindUnique },
    linkedMFAMec: {
      findUnique: mocks.linkedMFAMecFindUnique,
      create: mocks.linkedMFAMecCreate,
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

vi.mock("@simplewebauthn/server", () => ({
  generateRegistrationOptions: mocks.generateRegistrationOptions,
  verifyRegistrationResponse: mocks.verifyRegistrationResponse,
}));

vi.mock("~/server/internal/auth/webauthn", () => ({
  getRpId: mocks.getRpId,
}));

vi.mock("~/server/internal/auth/totp", () => ({
  dropEncodeArrayBase64: mocks.dropEncodeArrayBase64,
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    setSessionDataKey: mocks.setSessionDataKey,
    getSessionDataKey: mocks.getSessionDataKey,
    deleteSessionDataKey: mocks.deleteSessionDataKey,
  },
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { error: mocks.loggerError },
}));

describe("user WebAuthn MFA", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowUserSuperlevel.mockResolvedValue("user-1");
    mocks.getRpId.mockResolvedValue("drop.example");
    mocks.getExternalUrl.mockResolvedValue("https://drop.example");
  });

  describe("POST /api/v1/user/mfa/webauthn/start", () => {
    it("rejects with 403 when not superlevelled", async () => {
      mocks.allowUserSuperlevel.mockResolvedValue(undefined);
      await expect(
        startHandler(makeEvent({ body: { name: "Key" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the name is missing", async () => {
      await expect(startHandler(makeEvent({ body: {} }))).rejects.toMatchObject(
        { statusCode: 400 },
      );
    });

    it("rejects with 500 when the session user does not exist", async () => {
      mocks.userFindUnique.mockResolvedValue(null);
      await expect(
        startHandler(makeEvent({ body: { name: "Key" } })),
      ).rejects.toMatchObject({ statusCode: 500 });
    });

    it("stores registration options in the session", async () => {
      mocks.userFindUnique.mockResolvedValue({
        displayName: "Alice",
        username: "alice",
      });
      const options = { challenge: "c", user: { id: "u1" } };
      mocks.generateRegistrationOptions.mockResolvedValue(options);
      mocks.setSessionDataKey.mockResolvedValue(true);

      const result = await startHandler(
        makeEvent({ body: { name: "My Key" } }),
      );

      expect(result).toEqual(options);
      expect(mocks.generateRegistrationOptions).toHaveBeenCalledWith(
        expect.objectContaining({ rpID: "drop.example", userName: "alice" }),
      );
      expect(mocks.setSessionDataKey).toHaveBeenCalledWith(
        expect.anything(),
        "webauthn/options",
        JSON.stringify(options),
      );
      expect(mocks.setSessionDataKey).toHaveBeenCalledWith(
        expect.anything(),
        "webauthn/passkeyname",
        "My Key",
      );
    });
  });

  describe("POST /api/v1/user/mfa/webauthn/finish", () => {
    it("rejects with 400 when WebAuthn was not started", async () => {
      mocks.getSessionDataKey.mockResolvedValue(null);
      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when verification fails", async () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c", user: { id: "u1" } }),
      );
      mocks.verifyRegistrationResponse.mockRejectedValue(
        new Error("bad response"),
      );

      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.loggerError).toHaveBeenCalled();
    });

    it("rejects with 400 when the response is not verified", async () => {
      mocks.getSessionDataKey.mockResolvedValue(
        JSON.stringify({ challenge: "c", user: { id: "u1" } }),
      );
      mocks.verifyRegistrationResponse.mockResolvedValue({
        verified: false,
      });

      await expect(
        finishHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("registers the passkey on the WebAuthn mec", async () => {
      mocks.getSessionDataKey.mockImplementation((_h3: unknown, key: string) =>
        Promise.resolve(
          key === "webauthn/options"
            ? JSON.stringify({ challenge: "c", user: { id: "u1" } })
            : "My Key",
        ),
      );
      mocks.verifyRegistrationResponse.mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: "cred1",
            publicKey: new Uint8Array(32),
            counter: 0,
            transports: ["internal"],
          },
          credentialDeviceType: "singleDevice",
          credentialBackedUp: false,
        },
      });
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      const mec = {
        userId: "user-1",
        mec: "WebAuthn",
        credentials: { passkeys: [] as unknown[] },
      };
      mocks.linkedMFAMecCreate.mockResolvedValue(mec);
      mocks.dropEncodeArrayBase64.mockReturnValue("encoded-key");
      mocks.linkedMFAMecUpdate.mockResolvedValue({});

      await finishHandler(makeEvent({ body: { id: "cred1" } }));

      expect(mocks.linkedMFAMecUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_mec: { userId: "user-1", mec: "WebAuthn" } },
        }),
      );
      const saved = mocks.linkedMFAMecUpdate.mock.calls[0][0].data
        .credentials as { passkeys: Array<Record<string, unknown>> };
      expect(saved.passkeys).toHaveLength(1);
      expect(saved.passkeys[0]).toMatchObject({
        name: "My Key",
        id: "cred1",
        userId: "user-1",
        webAuthnUserId: "u1",
      });
    });
  });

  describe("DELETE /api/v1/user/mfa/webauthn", () => {
    const mecWithPasskeys = () => ({
      userId: "user-1",
      mec: "WebAuthn",
      credentials: {
        passkeys: [
          { id: "cred1", name: "One" },
          { id: "cred2", name: "Two" },
        ],
      },
    });

    it("rejects with 403 when not superlevelled", async () => {
      mocks.allowUserSuperlevel.mockResolvedValue(undefined);
      await expect(
        deleteHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when WebAuthn is not enabled", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      await expect(
        deleteHandler(makeEvent({ body: { id: "cred1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("removes the requested passkey", async () => {
      const mec = mecWithPasskeys();
      mocks.linkedMFAMecFindUnique.mockResolvedValue(mec);
      mocks.linkedMFAMecUpdate.mockResolvedValue({});

      await deleteHandler(makeEvent({ body: { id: "cred1" } }));

      const saved = mocks.linkedMFAMecUpdate.mock.calls[0][0].data
        .credentials as { passkeys: Array<{ id: string }> };
      expect(saved.passkeys).toEqual([{ id: "cred2", name: "Two" }]);
    });

    it("rejects with 404 for an unknown passkey id without removing others", async () => {
      const mec = mecWithPasskeys();
      mocks.linkedMFAMecFindUnique.mockResolvedValue(mec);

      await expect(
        deleteHandler(makeEvent({ body: { id: "nope" } })),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(mocks.linkedMFAMecUpdate).not.toHaveBeenCalled();
      expect(mec.credentials.passkeys).toHaveLength(2);
    });
  });
});
