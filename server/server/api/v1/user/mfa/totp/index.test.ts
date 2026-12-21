import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import startHandler from "./start.post";
import finishHandler from "./finish.post";

const mocks = vi.hoisted(() => ({
  allowUserSuperlevel: vi.fn(),
  linkedMFAMecFindUnique: vi.fn(),
  linkedMFAMecCreate: vi.fn(),
  linkedMFAMecDelete: vi.fn(),
  linkedMFAMecUpdate: vi.fn(),
  generateKey: vi.fn(),
  getKeyUri: vi.fn(),
  randomBytes: vi.fn(),
  totp: vi.fn(),
  dropEncodeArrayBase64: vi.fn(),
  dropDecodeArrayBase64: vi.fn(),
  b32e: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowUserSuperlevel: mocks.allowUserSuperlevel },
  aclManager: { allowUserSuperlevel: mocks.allowUserSuperlevel },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    linkedMFAMec: {
      findUnique: mocks.linkedMFAMecFindUnique,
      create: mocks.linkedMFAMecCreate,
      delete: mocks.linkedMFAMecDelete,
      update: mocks.linkedMFAMecUpdate,
    },
  },
}));

vi.mock("~/prisma/client/client", () => ({
  MFAMec: { WebAuthn: "WebAuthn", TOTP: "TOTP" },
}));

vi.mock("otp-io", () => ({
  generateKey: mocks.generateKey,
  getKeyUri: mocks.getKeyUri,
  totp: mocks.totp,
  SecretKey: class SecretKey {
    constructor(public bytes: unknown) {}
  },
}));

vi.mock("otp-io/crypto", () => ({
  randomBytes: mocks.randomBytes,
  hmac: vi.fn(),
}));

vi.mock("~/server/internal/auth/totp", () => ({
  dropEncodeArrayBase64: mocks.dropEncodeArrayBase64,
  dropDecodeArrayBase64: mocks.dropDecodeArrayBase64,
}));

vi.mock("~/server/internal/auth/base32", () => ({
  b32e: mocks.b32e,
}));

describe("user TOTP MFA setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowUserSuperlevel.mockResolvedValue("user-1");
  });

  describe("POST /api/v1/user/mfa/totp/start", () => {
    it("rejects with 403 when not superlevelled", async () => {
      mocks.allowUserSuperlevel.mockResolvedValue(undefined);
      await expect(startHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("rejects with 400 when TOTP is already enabled", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        userId: "user-1",
        mec: "TOTP",
        enabled: true,
      });
      await expect(startHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("replaces a stale disabled TOTP entry", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        userId: "user-1",
        mec: "TOTP",
        enabled: false,
      });
      mocks.linkedMFAMecDelete.mockResolvedValue({});
      mocks.randomBytes.mockReturnValue(new Uint8Array(20));
      mocks.generateKey.mockReturnValue({ bytes: new Uint8Array(20) });
      mocks.getKeyUri.mockReturnValue("otpauth://totp/Drop:user-1");
      mocks.dropEncodeArrayBase64.mockReturnValue("encoded");
      mocks.b32e.mockReturnValue("B32SECRET");
      mocks.linkedMFAMecCreate.mockResolvedValue({});

      const result = await startHandler(makeEvent({}));

      expect(mocks.linkedMFAMecDelete).toHaveBeenCalled();
      expect(result).toEqual({
        url: "otpauth://totp/Drop:user-1",
        secret: "B32SECRET",
      });
      expect(mocks.linkedMFAMecCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: "user-1",
          mec: "TOTP",
          enabled: false,
        }),
      });
    });

    it("creates a new disabled TOTP entry", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      mocks.randomBytes.mockReturnValue(new Uint8Array(20));
      mocks.generateKey.mockReturnValue({ bytes: new Uint8Array(20) });
      mocks.getKeyUri.mockReturnValue("otpauth://totp/Drop:user-1");
      mocks.dropEncodeArrayBase64.mockReturnValue("encoded");
      mocks.b32e.mockReturnValue("B32SECRET");
      mocks.linkedMFAMecCreate.mockResolvedValue({});

      const result = await startHandler(makeEvent({}));

      expect(result.secret).toBe("B32SECRET");
      expect(mocks.linkedMFAMecDelete).not.toHaveBeenCalled();
    });
  });

  describe("POST /api/v1/user/mfa/totp/finish", () => {
    it("rejects with 403 when not superlevelled", async () => {
      mocks.allowUserSuperlevel.mockResolvedValue(undefined);
      await expect(
        finishHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when TOTP setup was not started", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue(null);
      await expect(
        finishHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 for an invalid code", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        userId: "user-1",
        mec: "TOTP",
        credentials: { secret: "encoded" },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(20));
      mocks.totp.mockResolvedValue("654321");

      await expect(
        finishHandler(makeEvent({ body: { code: "123456" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.linkedMFAMecUpdate).not.toHaveBeenCalled();
    });

    it("enables TOTP for a valid code", async () => {
      mocks.linkedMFAMecFindUnique.mockResolvedValue({
        userId: "user-1",
        mec: "TOTP",
        credentials: { secret: "encoded" },
      });
      mocks.dropDecodeArrayBase64.mockReturnValue(new Uint8Array(20));
      mocks.totp.mockResolvedValue("123456");
      mocks.linkedMFAMecUpdate.mockResolvedValue({});

      await finishHandler(makeEvent({ body: { code: "123456" } }));

      expect(mocks.linkedMFAMecUpdate).toHaveBeenCalledWith({
        where: { userId_mec: { userId: "user-1", mec: "TOTP" } },
        data: { enabled: true },
      });
    });
  });
});
