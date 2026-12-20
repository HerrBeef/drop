import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import indexHandler from "./index.get";
import sessionHandler from "./session.post";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  fetchClient: vi.fn(),
  attachUserId: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: { getSession: mocks.getSession },
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: {
    fetchClient: mocks.fetchClient,
    attachUserId: mocks.attachUserId,
  },
}));

describe("GET /api/v1/client/auth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1" },
    });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getSession.mockResolvedValue(null);
    await expect(
      indexHandler(makeEvent({ path: "/auth?id=c1" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the client id is missing", async () => {
    await expect(
      indexHandler(makeEvent({ path: "/auth" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the client request does not exist", async () => {
    mocks.fetchClient.mockResolvedValue(null);
    await expect(
      indexHandler(makeEvent({ path: "/auth?id=nope" })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 when the client is already claimed by another user", async () => {
    mocks.fetchClient.mockResolvedValue({ userId: "user-2", data: {} });
    await expect(
      indexHandler(makeEvent({ path: "/auth?id=c1" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("attaches the user and returns the client data", async () => {
    const client = { userId: null, data: { name: "PC" } };
    mocks.fetchClient.mockResolvedValue(client);
    mocks.attachUserId.mockResolvedValue(undefined);

    const result = await indexHandler(makeEvent({ path: "/auth?id=c1" }));

    expect(result).toEqual({ name: "PC" });
    expect(mocks.attachUserId).toHaveBeenCalledWith("c1", "user-1");
  });

  it("allows re-attaching the same user", async () => {
    mocks.fetchClient.mockResolvedValue({ userId: "user-1", data: {} });
    mocks.attachUserId.mockResolvedValue(undefined);

    await indexHandler(makeEvent({ path: "/auth?id=c1" }));

    expect(mocks.attachUserId).toHaveBeenCalledWith("c1", "user-1");
  });
});

describe("POST /api/v1/client/auth/session", () => {
  it("is a no-op placeholder", async () => {
    const result = await sessionHandler(makeEvent({}));
    expect(result).toBeUndefined();
  });
});
