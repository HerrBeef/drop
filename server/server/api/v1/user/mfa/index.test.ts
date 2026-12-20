import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  linkedMFAMecFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { linkedMFAMec: { findMany: mocks.linkedMFAMecFindMany } },
}));

describe("GET /api/v1/user/mfa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns MFA mecs keyed by mechanism with available list", async () => {
    mocks.linkedMFAMecFindMany.mockResolvedValue([
      { mec: "TOTP", credentials: { secret: "abc" } },
    ]);

    const result = await handler(makeEvent({}));

    expect(result.mecs).toHaveProperty("TOTP");
    expect(result.available).toContain("TOTP");
    expect(result.available).toContain("WebAuthn");
  });

  it("sanitises TOTP credentials to an empty object", async () => {
    mocks.linkedMFAMecFindMany.mockResolvedValue([
      { mec: "TOTP", credentials: { secret: "super-secret" } },
    ]);

    const result = await handler(makeEvent({}));

    expect(result.mecs.TOTP.credentials).toEqual({});
  });

  it("sanitises WebAuthn credentials to passkey metadata only", async () => {
    mocks.linkedMFAMecFindMany.mockResolvedValue([
      {
        mec: "WebAuthn",
        credentials: {
          passkeys: [
            {
              name: "My Key",
              id: "key-1",
              created: "2026-01-01",
              publicKey: "secret-public-key",
              counter: 5,
            },
          ],
        },
      },
    ]);

    const result = await handler(makeEvent({}));

    const credentials = result.mecs.WebAuthn.credentials as Array<{
      name: string;
      id: string;
      created: string;
    }>;
    expect(credentials).toEqual([
      { name: "My Key", id: "key-1", created: "2026-01-01" },
    ]);
    // Sensitive fields must not leak
    expect(credentials[0]).not.toHaveProperty("publicKey");
    expect(credentials[0]).not.toHaveProperty("counter");
  });

  it("returns an empty mecs map when none are linked", async () => {
    mocks.linkedMFAMecFindMany.mockResolvedValue([]);

    const result = await handler(makeEvent({}));

    expect(result.mecs).toEqual({});
  });
});
