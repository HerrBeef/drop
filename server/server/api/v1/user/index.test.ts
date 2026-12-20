import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

describe("GET /api/v1/user (self)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the authenticated user", async () => {
    const user = { id: "user-1", username: "alice" };
    mocks.getUserACL.mockResolvedValue(user);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(user);
  });

  it("returns null for unauthenticated requests", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    expect(await handler(makeEvent({}))).toBeNull();
  });
});
