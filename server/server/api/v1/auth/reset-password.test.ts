import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./reset-password.post";

const mocks = vi.hoisted(() => ({
  linkedAuthMecFindFirst: vi.fn(),
  linkedAuthMecUpdateMany: vi.fn(),
  getSession: vi.fn(),
  deleteSessionDataKey: vi.fn(),
  signin: vi.fn(),
  createHashArgon2: vi.fn(),
  logFromRequest: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    linkedAuthMec: {
      findFirst: mocks.linkedAuthMecFindFirst,
      updateMany: mocks.linkedAuthMecUpdateMany,
    },
  },
}));

vi.mock("~/server/internal/session", () => ({
  default: {
    getSession: mocks.getSession,
    deleteSessionDataKey: mocks.deleteSessionDataKey,
    signin: mocks.signin,
  },
  PASSWORD_RESET_SESSION_KEY: "passwordResetUserId",
}));

vi.mock("~/server/internal/auth", () => ({
  createHashArgon2: mocks.createHashArgon2,
}));

vi.mock("~/server/internal/audit", () => ({
  default: { logFromRequest: mocks.logFromRequest },
}));

describe("POST /api/v1/auth/reset-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({
      data: { passwordResetUserId: "user-1" },
    });
    mocks.linkedAuthMecFindFirst.mockResolvedValue({
      user: { enabled: true },
    });
    mocks.linkedAuthMecUpdateMany.mockResolvedValue({ count: 1 });
    mocks.createHashArgon2.mockResolvedValue("argon2-hash");
    mocks.deleteSessionDataKey.mockResolvedValue(true);
    mocks.signin.mockResolvedValue("signin");
  });

  it("rejects invalid passwords with 400", async () => {
    await expect(
      handler(makeEvent({ body: { password: "short" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("rejects requests without a reset session with 403", async () => {
    mocks.getSession.mockResolvedValue(undefined);

    await expect(
      handler(makeEvent({ body: { password: "new-password" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.linkedAuthMecUpdateMany).not.toHaveBeenCalled();
  });

  it("rejects disabled users and accounts that are not legacy with 403", async () => {
    mocks.linkedAuthMecFindFirst.mockResolvedValue(null);

    await expect(
      handler(makeEvent({ body: { password: "new-password" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.linkedAuthMecUpdateMany).not.toHaveBeenCalled();
  });

  it("upgrades the legacy credential and signs in", async () => {
    const result = await handler(
      makeEvent({
        body: { password: "new-password", rememberMe: true },
      }),
    );

    expect(mocks.createHashArgon2).toHaveBeenCalledWith("new-password");
    expect(mocks.linkedAuthMecUpdateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", mec: "Simple", version: 1 },
      data: { version: 2, credentials: "argon2-hash" },
    });
    expect(mocks.deleteSessionDataKey).toHaveBeenCalledWith(
      expect.anything(),
      "passwordResetUserId",
    );
    expect(mocks.signin).toHaveBeenCalledWith(expect.anything(), "user-1", {
      rememberMe: true,
    });
    expect(result).toEqual({ userId: "user-1", result: "signin" });
  });

  it("rejects when the legacy credential was concurrently changed", async () => {
    mocks.linkedAuthMecUpdateMany.mockResolvedValue({ count: 0 });

    await expect(
      handler(makeEvent({ body: { password: "new-password" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.signin).not.toHaveBeenCalled();
  });

  it("rejects when the post-reset session cannot be created", async () => {
    mocks.signin.mockResolvedValue("fail");

    await expect(
      handler(makeEvent({ body: { password: "new-password" } })),
    ).rejects.toMatchObject({ statusCode: 500 });
  });
});
