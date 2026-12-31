import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent, makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  getUserAllByGame: vi.fn(),
  upload: vi.fn(),
  gameFindUnique: vi.fn(),
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/screenshots", () => ({
  default: {
    getUserAllByGame: mocks.getUserAllByGame,
    upload: mocks.upload,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findUnique: mocks.gameFindUnique },
    client: {
      findUnique: mocks.clientFindUnique,
      updateMany: mocks.clientUpdateMany,
    },
  },
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({
  default: { verify: mocks.jwtVerify },
}));

describe("screenshots for a game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", username: "alice" },
    });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  describe("GET /api/v1/screenshots/game/[id]", () => {
    it("rejects unauthenticated requests with 403", async () => {
      mocks.getUserIdACL.mockResolvedValue(undefined);
      await expect(
        getHandler(makeEvent({ params: { id: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the game ID is missing", async () => {
      await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("returns the user's screenshots for the game", async () => {
      const screenshots = [{ id: "s1", gameId: "g1" }];
      mocks.getUserAllByGame.mockResolvedValue(screenshots);

      const result = await getHandler(makeEvent({ params: { id: "g1" } }));

      expect(result).toEqual(screenshots);
      expect(mocks.getUserAllByGame).toHaveBeenCalledWith("user-1", "g1");
    });
  });

  describe("POST /api/v1/screenshots/game/[id]", () => {
    it("rejects unauthenticated requests with 403", async () => {
      await expect(
        postHandler(makeEvent({ params: { id: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the game ID is missing", async () => {
      await expect(postHandler(makeClientEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("rejects with 400 for an invalid game ID", async () => {
      mocks.gameFindUnique.mockResolvedValue(null);
      await expect(
        postHandler(makeClientEvent({ params: { id: "nope" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("uploads the screenshot as the user attached to the client", async () => {
      mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
      mocks.upload.mockResolvedValue(undefined);

      const event = makeClientEvent({ params: { id: "g1" } });
      await postHandler(event);

      expect(mocks.upload).toHaveBeenCalledWith(
        "user-1",
        "g1",
        event.node.req,
        undefined,
      );
    });

    it("passes the capture time header to the manager", async () => {
      mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
      mocks.upload.mockResolvedValue(undefined);

      const capturedAt = "2025-01-15T10:30:00.000Z";
      const event = makeClientEvent({
        params: { id: "g1" },
        headers: { "x-screenshot-captured-at": capturedAt },
      });
      await postHandler(event);

      expect(mocks.upload).toHaveBeenCalledWith(
        "user-1",
        "g1",
        event.node.req,
        capturedAt,
      );
    });
  });
});
