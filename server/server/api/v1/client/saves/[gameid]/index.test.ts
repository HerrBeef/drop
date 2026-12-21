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
  saveSlotFindMany: vi.fn(),
  saveSlotCreate: vi.fn(),
  settingsGet: vi.fn(),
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
      findMany: mocks.saveSlotFindMany,
      create: mocks.saveSlotCreate,
    },
  },
}));

vi.mock("~/server/internal/config/application-configuration", () => ({
  applicationSettings: { get: mocks.settingsGet },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({ user: { id: "user-1", admin: false } })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("client saves for a game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["CloudSaves"]);
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
  });

  describe("GET /api/v1/client/saves/[gameid]", () => {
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

    it("returns the save slots for the game", async () => {
      const saves = [{ userId: "user-1", gameId: "g1", index: 0 }];
      mocks.saveSlotFindMany.mockResolvedValue(saves);

      const result = await getHandler(
        makeClientEvent({ params: { gameid: "g1" } }),
      );

      expect(result).toEqual(saves);
      expect(mocks.saveSlotFindMany).toHaveBeenCalledWith({
        where: { userId: "user-1", gameId: "g1" },
      });
    });
  });

  describe("POST /api/v1/client/saves/[gameid]", () => {
    it("rejects with 400 when out of save slots", async () => {
      mocks.saveSlotFindMany.mockResolvedValue([{ index: 0 }, { index: 1 }]);
      mocks.settingsGet.mockResolvedValue(2);

      await expect(
        postHandler(makeClientEvent({ params: { gameid: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.saveSlotCreate).not.toHaveBeenCalled();
    });

    it("creates a slot at the first free index", async () => {
      mocks.saveSlotFindMany.mockResolvedValue([{ index: 0 }, { index: 1 }]);
      mocks.settingsGet.mockResolvedValue(10);
      const newSlot = { userId: "user-1", gameId: "g1", index: 2 };
      mocks.saveSlotCreate.mockResolvedValue(newSlot);

      const result = await postHandler(
        makeClientEvent({ params: { gameid: "g1" } }),
      );

      expect(result).toEqual(newSlot);
      expect(mocks.saveSlotCreate).toHaveBeenCalledWith({
        data: {
          userId: "user-1",
          gameId: "g1",
          index: 2,
          lastUsedClientId: "client-1",
        },
      });
    });

    it("fills gaps in the slot indices", async () => {
      mocks.saveSlotFindMany.mockResolvedValue([{ index: 1 }]);
      mocks.settingsGet.mockResolvedValue(10);
      mocks.saveSlotCreate.mockResolvedValue({ index: 0 });

      await postHandler(makeClientEvent({ params: { gameid: "g1" } }));

      expect(mocks.saveSlotCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ index: 0 }),
        }),
      );
    });
  });
});
