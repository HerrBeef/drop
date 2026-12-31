import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";

import handler from "./simple.post";

const mocks = vi.hoisted(() => ({
  linkedAuthMecFindFirst: vi.fn(),
  sessionSignin: vi.fn(),
  startPasswordReset: vi.fn(),
  getAuthProviders: vi.fn(),
  checkHashArgon2: vi.fn(),
  checkHashBcrypt: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    linkedAuthMec: { findFirst: mocks.linkedAuthMecFindFirst },
  },
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    signin: mocks.sessionSignin,
    startPasswordReset: mocks.startPasswordReset,
  },
}));

vi.mock("~/server/internal/auth", () => ({
  default: { getAuthProviders: mocks.getAuthProviders },
  checkHashArgon2: mocks.checkHashArgon2,
  checkHashBcrypt: mocks.checkHashBcrypt,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const validBody = { username: "alice", password: "hunter2" };

describe("POST /api/v1/auth/signin/simple", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthProviders.mockReturnValue({ Simple: true, OpenID: undefined });
    mocks.sessionSignin.mockResolvedValue("session-token");
    mocks.startPasswordReset.mockResolvedValue(true);
  });

  it("rejects with 403 when simple auth is disabled", async () => {
    mocks.getAuthProviders.mockReturnValue({
      Simple: false,
      OpenID: undefined,
    });
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 403 },
    );
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      handler(makeEvent({ body: { username: "alice" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(handler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 401 when the user is not found", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue(null);
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 401 },
    );
  });

  it("rejects with 403 when the user is disabled", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: "hash",
      user: { enabled: false },
    });
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 403 },
    );
  });

  it("rejects with 401 on a wrong argon2 password (v2)", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: "argon2-hash",
      user: { enabled: true },
    });
    mocks.checkHashArgon2.mockResolvedValue(false);

    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 401 },
    );
    expect(mocks.checkHashArgon2).toHaveBeenCalledWith(
      "hunter2",
      "argon2-hash",
    );
    expect(mocks.sessionSignin).not.toHaveBeenCalled();
  });

  it("rejects with 401 on a wrong bcrypt password (legacy v1)", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 1,
      credentials: ["alice", "bcrypt-hash"],
      user: { enabled: true },
    });
    mocks.checkHashBcrypt.mockResolvedValue(false);

    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 401 },
    );
    expect(mocks.checkHashBcrypt).toHaveBeenCalledWith(
      "hunter2",
      "bcrypt-hash",
    );
  });

  it("rejects with 500 when the v2 hash is missing", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: null,
      user: { enabled: true },
    });
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 500 },
    );
  });

  it("rejects with 500 when the legacy v1 hash is missing", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 1,
      credentials: ["alice"],
      user: { enabled: true },
    });
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 500 },
    );
  });

  it("signs in with a correct argon2 password (v2)", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: "argon2-hash",
      user: { enabled: true },
    });
    mocks.checkHashArgon2.mockResolvedValue(true);

    const result = await handler(makeEvent({ body: validBody }));

    expect(result).toEqual({ userId: "user-1", result: "session-token" });
    expect(mocks.sessionSignin).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      {
        rememberMe: false,
      },
    );
  });

  it("requires a password reset after a correct bcrypt password (legacy v1)", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 1,
      credentials: ["alice", "bcrypt-hash"],
      user: { enabled: true },
    });
    mocks.checkHashBcrypt.mockResolvedValue(true);

    const result = await handler(makeEvent({ body: validBody }));

    expect(result).toEqual({
      userId: "user-1",
      result: "mustResetPassword",
    });
    expect(mocks.startPasswordReset).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
    );
    expect(mocks.sessionSignin).not.toHaveBeenCalled();
  });

  it("rejects when the legacy reset session cannot be created", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 1,
      credentials: ["alice", "bcrypt-hash"],
      user: { enabled: true },
    });
    mocks.checkHashBcrypt.mockResolvedValue(true);
    mocks.startPasswordReset.mockResolvedValue(false);

    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 500 },
    );
    expect(mocks.sessionSignin).not.toHaveBeenCalled();
  });

  it("passes rememberMe through to the session handler", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: "argon2-hash",
      user: { enabled: true },
    });
    mocks.checkHashArgon2.mockResolvedValue(true);

    await handler(makeEvent({ body: { ...validBody, rememberMe: true } }));

    expect(mocks.sessionSignin).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      {
        rememberMe: true,
      },
    );
  });

  it("rejects with 500 when session creation fails", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      userId: "user-1",
      version: 2,
      credentials: "argon2-hash",
      user: { enabled: true },
    });
    mocks.checkHashArgon2.mockResolvedValue(true);
    mocks.sessionSignin.mockResolvedValue("fail");

    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 500 },
    );
  });
});
