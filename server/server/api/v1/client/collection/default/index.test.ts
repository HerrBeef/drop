import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./entry.post";
import deleteHandler from "./entry.delete";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  fetchLibrary: vi.fn(),
  libraryAdd: vi.fn(),
  libraryRemove: vi.fn(),
  gameCount: vi.fn(),
  getGameAccessFilter: vi.fn(),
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
    game: { count: mocks.gameCount },
  },
}));

vi.mock("~/server/internal/userlibrary", () => ({
  default: {
    fetchLibrary: mocks.fetchLibrary,
    libraryAdd: mocks.libraryAdd,
    libraryRemove: mocks.libraryRemove,
  },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameAccessFilter: mocks.getGameAccessFilter,
}));

describe("client default collection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  describe("GET /api/v1/client/collection/default", () => {
    it("returns the user's library", async () => {
      const library = { entries: [{ game: { id: "g1" } }] };
      mocks.fetchLibrary.mockResolvedValue(library);

      const result = await getHandler(makeClientEvent({}));

      expect(result).toEqual(library);
      expect(mocks.fetchLibrary).toHaveBeenCalledWith("user-1");
    });
  });

  describe("POST /api/v1/client/collection/default/entry", () => {
    it("rejects with 400 when the game ID is missing", async () => {
      await expect(
        postHandler(makeClientEvent({ body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when the game fails the access filter", async () => {
      mocks.getGameAccessFilter.mockResolvedValue({ hidden: false });
      mocks.gameCount.mockResolvedValue(0);

      await expect(
        postHandler(makeClientEvent({ body: { id: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(mocks.libraryAdd).not.toHaveBeenCalled();
    });

    it("adds the game to the default collection", async () => {
      mocks.getGameAccessFilter.mockResolvedValue(null);
      mocks.libraryAdd.mockResolvedValue(undefined);

      const result = await postHandler(makeClientEvent({ body: { id: "g1" } }));

      expect(result).toEqual({});
      expect(mocks.libraryAdd).toHaveBeenCalledWith("g1", "user-1");
    });

    it("adds the game when it passes the access filter", async () => {
      mocks.getGameAccessFilter.mockResolvedValue({ hidden: false });
      mocks.gameCount.mockResolvedValue(1);
      mocks.libraryAdd.mockResolvedValue(undefined);

      await postHandler(makeClientEvent({ body: { id: "g1" } }));

      expect(mocks.gameCount).toHaveBeenCalledWith({
        where: { id: "g1", hidden: false },
      });
      expect(mocks.libraryAdd).toHaveBeenCalledWith("g1", "user-1");
    });
  });

  describe("DELETE /api/v1/client/collection/default/entry", () => {
    it("rejects with 400 when the game ID is missing", async () => {
      await expect(
        deleteHandler(makeClientEvent({ body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("removes the game from the default collection", async () => {
      mocks.libraryRemove.mockResolvedValue(undefined);

      const result = await deleteHandler(
        makeClientEvent({ body: { id: "g1" } }),
      );

      expect(result).toEqual({});
      expect(mocks.libraryRemove).toHaveBeenCalledWith("g1", "user-1");
    });
  });
});
