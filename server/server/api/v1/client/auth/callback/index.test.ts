import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.post";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  fetchClient: vi.fn(),
  generateAuthToken: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: { getSession: mocks.getSession },
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: {
    fetchClient: mocks.fetchClient,
    generateAuthToken: mocks.generateAuthToken,
  },
}));

describe("POST /api/v1/client/auth/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1" },
    });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ body: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 for an invalid client id", async () => {
    mocks.fetchClient.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ body: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 403 when the client belongs to another user", async () => {
    mocks.fetchClient.mockResolvedValue({ userId: "user-2" });
    await expect(
      handler(makeEvent({ body: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns a redirect deep link and token", async () => {
    mocks.fetchClient.mockResolvedValue({ userId: "user-1" });
    mocks.generateAuthToken.mockResolvedValue("token-1");

    const result = await handler(makeEvent({ body: { id: "c1" } }));

    expect(result).toEqual({
      redirect: "drop://handshake/c1/token-1",
      token: "c1/token-1",
    });
  });
});
