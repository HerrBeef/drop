import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./setup.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  aPITokenDeleteMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    aPIToken: { deleteMany: mocks.aPITokenDeleteMany },
  },
}));

describe("POST /api/v1/setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.aPITokenDeleteMany.mockResolvedValue({ count: 1 });
  });

  it("rejects without a setup token with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("revokes all setup tokens", async () => {
    await handler(makeEvent({}));

    expect(mocks.aPITokenDeleteMany).toHaveBeenCalledWith({
      where: {
        mode: "System",
        acls: { hasSome: ["setup"] },
      },
    });
  });
});
