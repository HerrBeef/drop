import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  linkedAuthMecFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { linkedAuthMec: { findMany: mocks.linkedAuthMecFindMany } },
}));

describe("GET /api/v1/user/auth", () => {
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

  it("returns auth mecs keyed by mechanism with available list", async () => {
    mocks.linkedAuthMecFindMany.mockResolvedValue([
      { mec: "Simple", userId: "user-1", enabled: true },
    ]);

    const result = await handler(makeEvent({}));

    expect(result.mecs).toHaveProperty("Simple");
    expect(result.mecs.Simple.enabled).toBe(true);
    expect(result.available).toContain("Simple");
    expect(result.available).toContain("OpenID");
  });

  it("omits credentials from the response", async () => {
    mocks.linkedAuthMecFindMany.mockResolvedValue([
      { mec: "Simple", userId: "user-1", enabled: true },
    ]);

    await handler(makeEvent({}));

    expect(mocks.linkedAuthMecFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-1" },
        omit: { credentials: true },
      }),
    );
  });

  it("returns an empty mecs map when none are linked", async () => {
    mocks.linkedAuthMecFindMany.mockResolvedValue([]);

    const result = await handler(makeEvent({}));

    expect(result.mecs).toEqual({});
  });
});
