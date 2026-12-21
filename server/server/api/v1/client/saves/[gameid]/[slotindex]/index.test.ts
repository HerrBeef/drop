import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  gameFindUnique: vi.fn(),
  saveSlotFindUnique: vi.fn(),
  saveSlotDeleteMany: vi.fn(),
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
    saveSlot: {
      findUnique: mocks.saveSlotFindUnique,
      deleteMany: mocks.saveSlotDeleteMany,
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

describe("client save slot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["CloudSaves"]);
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
  });

  describe("GET /api/v1/client/saves/[gameid]/[slotindex]", () => {
    it("rejects with 403 when the capability is missing", async () => {
      mockClient([]);
      await expect(
        getHandler(
          makeClientEvent({ params: { gameid: "g1", slotindex: "0" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    it("rejects with 400 when the slotindex is missing", async () => {
      await expect(
        getHandler(makeClientEvent({ params: { gameid: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when the slotindex is not a number", async () => {
      await expect(
        getHandler(
          makeClientEvent({ params: { gameid: "g1", slotindex: "abc" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 for an invalid game ID", async () => {
      mocks.gameFindUnique.mockResolvedValue(null);
      await expect(
        getHandler(
          makeClientEvent({ params: { gameid: "nope", slotindex: "0" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when the save does not exist", async () => {
      mocks.saveSlotFindUnique.mockResolvedValue(null);
      await expect(
        getHandler(
          makeClientEvent({ params: { gameid: "g1", slotindex: "0" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("returns the save slot", async () => {
      const save = { userId: "user-1", gameId: "g1", index: 0, data: "blob" };
      mocks.saveSlotFindUnique.mockResolvedValue(save);

      const result = await getHandler(
        makeClientEvent({ params: { gameid: "g1", slotindex: "0" } }),
      );

      expect(result).toEqual(save);
      expect(mocks.saveSlotFindUnique).toHaveBeenCalledWith({
        where: { id: { userId: "user-1", gameId: "g1", index: 0 } },
      });
    });
  });

  describe("DELETE /api/v1/client/saves/[gameid]/[slotindex]", () => {
    it("rejects with 400 when the slotindex is not a number", async () => {
      await expect(
        deleteHandler(
          makeClientEvent({ params: { gameid: "g1", slotindex: "abc" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when no save was deleted", async () => {
      mocks.saveSlotDeleteMany.mockResolvedValue({ count: 0 });
      await expect(
        deleteHandler(
          makeClientEvent({ params: { gameid: "g1", slotindex: "0" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("deletes the save slot", async () => {
      mocks.saveSlotDeleteMany.mockResolvedValue({ count: 1 });

      await deleteHandler(
        makeClientEvent({ params: { gameid: "g1", slotindex: "3" } }),
      );

      expect(mocks.saveSlotDeleteMany).toHaveBeenCalledWith({
        where: { userId: "user-1", gameId: "g1", index: 3 },
      });
    });
  });
});
