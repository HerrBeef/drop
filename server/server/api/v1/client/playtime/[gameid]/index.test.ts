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
  playtimeFindUniqueOrThrow: vi.fn(),
  playtimeUpsert: vi.fn(),
  playtimeSessionCreateMany: vi.fn(),
  playtimeSessionFindUnique: vi.fn(),
  transaction: vi.fn(),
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
      findUniqueOrThrow: mocks.playtimeFindUniqueOrThrow,
      upsert: mocks.playtimeUpsert,
    },
    playtimeSession: {
      createMany: mocks.playtimeSessionCreateMany,
      findUnique: mocks.playtimeSessionFindUnique,
    },
    $transaction: mocks.transaction,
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
    mocks.transaction.mockImplementation(
      async (
        callback: (transaction: {
          playtimeSession: {
            createMany: typeof mocks.playtimeSessionCreateMany;
            findUnique: typeof mocks.playtimeSessionFindUnique;
          };
          playtime: {
            findUniqueOrThrow: typeof mocks.playtimeFindUniqueOrThrow;
            upsert: typeof mocks.playtimeUpsert;
          };
        }) => unknown,
      ) =>
        callback({
          playtimeSession: {
            createMany: mocks.playtimeSessionCreateMany,
            findUnique: mocks.playtimeSessionFindUnique,
          },
          playtime: {
            findUniqueOrThrow: mocks.playtimeFindUniqueOrThrow,
            upsert: mocks.playtimeUpsert,
          },
        }),
    );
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

    it("upserts legacy playtime with an increment", async () => {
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
      expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("records a new session and increments playtime once", async () => {
      const sessionId = "123e4567-e89b-42d3-a456-426614174000";
      const playtime = { gameId: "g1", userId: "user-1", seconds: 60 };
      mocks.playtimeSessionCreateMany.mockResolvedValue({ count: 1 });
      mocks.playtimeUpsert.mockResolvedValue(playtime);

      const result = await postHandler(
        makeClientEvent({
          params: { gameid: "g1" },
          body: { id: sessionId, clientId: "client-1", seconds: 60 },
        }),
      );

      expect(result).toEqual(playtime);
      expect(mocks.playtimeSessionCreateMany).toHaveBeenCalledWith({
        data: {
          id: sessionId,
          gameId: "g1",
          userId: "user-1",
          clientId: "client-1",
          seconds: 60,
        },
        skipDuplicates: true,
      });
      expect(mocks.playtimeUpsert).toHaveBeenCalledWith({
        where: { gameId_userId: { gameId: "g1", userId: "user-1" } },
        create: { gameId: "g1", userId: "user-1", seconds: 60 },
        update: { seconds: { increment: 60 } },
      });
    });

    it("does not increment playtime for a duplicate session", async () => {
      const sessionId = "123e4567-e89b-42d3-a456-426614174000";
      const playtime = { gameId: "g1", userId: "user-1", seconds: 60 };
      mocks.playtimeSessionCreateMany.mockResolvedValue({ count: 0 });
      mocks.playtimeSessionFindUnique.mockResolvedValue({
        id: sessionId,
        gameId: "g1",
        userId: "user-1",
        clientId: "client-1",
        seconds: 60,
      });
      mocks.playtimeFindUniqueOrThrow.mockResolvedValue(playtime);

      const result = await postHandler(
        makeClientEvent({
          params: { gameid: "g1" },
          body: { id: sessionId, clientId: "client-1", seconds: 60 },
        }),
      );

      expect(result).toEqual(playtime);
      expect(mocks.playtimeUpsert).not.toHaveBeenCalled();
    });

    it("rejects a duplicate session with different data", async () => {
      const sessionId = "123e4567-e89b-42d3-a456-426614174000";
      mocks.playtimeSessionCreateMany.mockResolvedValue({ count: 0 });
      mocks.playtimeSessionFindUnique.mockResolvedValue({
        id: sessionId,
        gameId: "g1",
        userId: "user-1",
        clientId: "client-1",
        seconds: 30,
      });

      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "g1" },
            body: { id: sessionId, clientId: "client-1", seconds: 60 },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(mocks.playtimeUpsert).not.toHaveBeenCalled();
    });

    it("rejects a session submitted by a different client", async () => {
      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "g1" },
            body: {
              id: "123e4567-e89b-42d3-a456-426614174000",
              clientId: "client-2",
              seconds: 60,
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("rejects an invalid session UUID", async () => {
      await expect(
        postHandler(
          makeClientEvent({
            params: { gameid: "g1" },
            body: { id: "not-a-uuid", clientId: "client-1", seconds: 60 },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.transaction).not.toHaveBeenCalled();
    });
  });
});
