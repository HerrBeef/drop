import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./superlevel";

const mocks = vi.hoisted(() => ({
  allowUserSuperlevel: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowUserSuperlevel: mocks.allowUserSuperlevel },
}));

describe("/api/v1/user/superlevel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns true when the session is superlevelled", async () => {
    mocks.allowUserSuperlevel.mockResolvedValue("user-1");
    const result = await handler(makeEvent({}));
    expect(result).toBe(true);
  });

  it("returns false when the session is not superlevelled", async () => {
    mocks.allowUserSuperlevel.mockResolvedValue(undefined);
    const result = await handler(makeEvent({}));
    expect(result).toBe(false);
  });
});
