import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./token.get";

const mocks = vi.hoisted(() => ({
  fetchAllACLs: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { fetchAllACLs: mocks.fetchAllACLs },
}));

describe("GET /api/v1/token", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the caller's ACLs", async () => {
    const acls = ["user:read", "user:store:read"];
    mocks.fetchAllACLs.mockResolvedValue(acls);

    const result = await handler(makeEvent({}));

    expect(result).toEqual(acls);
  });

  it("returns undefined for unauthenticated requests", async () => {
    mocks.fetchAllACLs.mockResolvedValue(undefined);
    expect(await handler(makeEvent({}))).toBeUndefined();
  });
});
