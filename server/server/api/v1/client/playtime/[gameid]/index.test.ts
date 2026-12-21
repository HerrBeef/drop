import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  gameFindUnique: vi.fn(),
  playtimeFindUnique: vi.fn(),
  playtimeUpsert: vi.fn(),
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({
  default: { verify: mocks.jwtVerify },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    client: {
      findUnique: mocks.clientFindUnique,
      updateMany: mocks.clientUpdateMany,
    },
    game: { findUnique: mocks.gameFindUnique },
    playtime: {
      findUnique: mocks.playtimeFindUnique,
      upsert: mocks.playtimeUpsert,
    },
  },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({ user: { id: "user-1", admin: false } })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("client playtime for a game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["TrackPlaytime"]);
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
  });

  describe("GET /api/v1/client/playtime/[gameid]", () => {
    it("rejects with 403 when the capability is missing", async () => {
      mockClient([]);
      await expect(
        getHandler(makeClientEvent({ params: { gameid: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the gameid is missing", async () => {
      await expect(getHandler(makeClientEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("rejects with 400 for an invalid game ID", async () => {
      mocks.gameFindUnique.mockResolvedValue(null);
      await expect(
        getHandler(makeClientEvent({ params: { gameid: "nope" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when no playtime is recorded", async () => {
      mocks.playtimeFindUnique.mockResolvedValue(null);
      await expect(
        getHandler(makeClientEvent({ params: { gameid: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("returns the playtime for the game", async () => {
      const playtime = { gameId: "g1", userId: "user-1", seconds: 60 };
      mocks.playtimeFindUnique.mockResolvedValue(playtime);

      const result = await getHandler(
        makeClientEvent({ params: { gameid: "g1" } }),
      );

      expect(result).toEqual(playtime);
      expect(mocks.playtimeFindUnique).toHaveBeenCalledWith({
        where: { gameId_userId: { gameId: "g1", userId: "user-1" } },
      });
    });
  });

  describe("POST /api/v1/client/playtime/[gameid]", () => {
    it("rejects with 403 when the capability is missing", async () => {
      mockClient([]);
      await expect(
        postHandler(
          makeClientEvent({ params: { gameid: "g1" }, body: { seconds: 60 } }),
        ),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 for an invalid game ID", async () => {
      mocks.gameFindUnique.mockResolvedValue(null);
      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "nope" },
            body: { seconds: 60 },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when seconds is not an integer", async () => {
      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "g1" },
            body: { seconds: 1.5 },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when seconds is zero or negative", async () => {
      await expect(
        postHandler(
          makeClientEvent({ params: { gameid: "g1" }, body: { seconds: 0 } }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when seconds exceeds one year", async () => {
      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "g1" },
            body: { seconds: 31536001 },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("upserts the playtime with an increment", async () => {
      const playtime = { gameId: "g1", userId: "user-1", seconds: 120 };
      mocks.playtimeUpsert.mockResolvedValue(playtime);

      const result = await postHandler(
        makeClientEvent({ params: { gameid: "g1" }, body: { seconds: 60 } }),
      );

      expect(result).toEqual(playtime);
      expect(mocks.playtimeUpsert).toHaveBeenCalledWith({
        where: { gameId_userId: { gameId: "g1", userId: "user-1" } },
        create: { gameId: "g1", userId: "user-1", seconds: 60 },
        update: { seconds: { increment: 60 } },
      });
    });
  });
});
