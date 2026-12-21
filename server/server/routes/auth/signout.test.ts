import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./signout.get";

const mocks = vi.hoisted(() => ({
  signout: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: { signout: mocks.signout },
}));

describe("GET /routes/auth/signout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signout.mockResolvedValue(undefined);
  });

  it("signs out the session and redirects to sign-in", async () => {
    const event = makeEvent({ path: "/auth/signout" });
    await handler(event);

    expect(mocks.signout).toHaveBeenCalledWith(event);
    expect(event.node.res.statusCode).toBe(302);
    expect(getResHeader(event, "location")).toBe("/auth/signin");
  });
});
