import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  linkedMFAMecFindMany: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: { getSession: mocks.getSession },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { linkedMFAMec: { findMany: mocks.linkedMFAMecFindMany } },
}));

describe("GET /api/v1/auth/mfa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when there is no session", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects when the session is unauthenticated", async () => {
    mocks.getSession.mockResolvedValue({ authenticated: false });
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects when the session auth level is 0 (MFA pending)", async () => {
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1", level: 0 },
    });
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's linked MFA mechanisms", async () => {
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1", level: 1 },
    });
    mocks.linkedMFAMecFindMany.mockResolvedValue([
      { mec: "TOTP" },
      { mec: "WebAuthn" },
    ]);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(["TOTP", "WebAuthn"]);
    expect(mocks.linkedMFAMecFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user-1" } }),
    );
  });

  it("returns an empty array when no MFA is configured", async () => {
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1", level: 1 },
    });
    mocks.linkedMFAMecFindMany.mockResolvedValue([]);

    expect(await handler(makeEvent({}))).toEqual([]);
  });
});
