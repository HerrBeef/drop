import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  fetchClientIdByCode: vi.fn(),
  fetchClient: vi.fn(),
  generateAuthToken: vi.fn(),
  sendAuthToken: vi.fn(),
}));

vi.mock("~/server/internal/session", () => ({
  default: { getSession: mocks.getSession },
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: {
    fetchClientIdByCode: mocks.fetchClientIdByCode,
    fetchClient: mocks.fetchClient,
    generateAuthToken: mocks.generateAuthToken,
    sendAuthToken: mocks.sendAuthToken,
  },
}));

describe("client auth code endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({
      authenticated: { userId: "user-1" },
    });
  });

  describe("GET /api/v1/client/auth/code", () => {
    it("rejects unauthenticated requests with 403", async () => {
      mocks.getSession.mockResolvedValue(null);
      await expect(
        getHandler(makeEvent({ path: "/code?code=abc" })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the code is missing", async () => {
      await expect(
        getHandler(makeEvent({ path: "/code" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 for an invalid code", async () => {
      mocks.fetchClientIdByCode.mockResolvedValue(null);
      await expect(
        getHandler(makeEvent({ path: "/code?code=abc" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("resolves the code to a client id, uppercased", async () => {
      mocks.fetchClientIdByCode.mockResolvedValue("client-1");

      const result = await getHandler(makeEvent({ path: "/code?code=ab-cd" }));

      expect(result).toBe("client-1");
      expect(mocks.fetchClientIdByCode).toHaveBeenCalledWith("AB-CD");
    });
  });

  describe("POST /api/v1/client/auth/code", () => {
    it("rejects unauthenticated requests with 403", async () => {
      mocks.getSession.mockResolvedValue(null);
      await expect(
        postHandler(makeEvent({ body: { id: "c1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 for an invalid client id", async () => {
      mocks.fetchClient.mockResolvedValue(null);
      await expect(
        postHandler(makeEvent({ body: { id: "nope" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 403 when the client belongs to another user", async () => {
      mocks.fetchClient.mockResolvedValue({ userId: "user-2" });
      await expect(
        postHandler(makeEvent({ body: { id: "c1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 500 when no client is listening", async () => {
      mocks.fetchClient.mockResolvedValue({
        userId: "user-1",
        peerConnected: false,
      });
      await expect(
        postHandler(makeEvent({ body: { id: "c1" } })),
      ).rejects.toMatchObject({ statusCode: 500 });
    });

    it("generates and sends the auth token to the listening client", async () => {
      mocks.fetchClient.mockResolvedValue({
        userId: "user-1",
        peerConnected: true,
      });
      mocks.generateAuthToken.mockResolvedValue("token-1");
      mocks.sendAuthToken.mockResolvedValue(undefined);

      await postHandler(makeEvent({ body: { id: "c1" } }));

      expect(mocks.generateAuthToken).toHaveBeenCalledWith("c1");
      expect(mocks.sendAuthToken).toHaveBeenCalledWith("c1", "token-1");
    });
  });
});
