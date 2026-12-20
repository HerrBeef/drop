import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import postHandler from "./entry.post";
import deleteHandler from "./entry.delete";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  collectionAdd: vi.fn(),
  collectionRemove: vi.fn(),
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
  },
}));

vi.mock("~/server/internal/userlibrary", () => ({
  default: {
    collectionAdd: mocks.collectionAdd,
    collectionRemove: mocks.collectionRemove,
  },
}));

describe("client collection entries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  describe("POST /api/v1/client/collection/[id]/entry", () => {
    it("rejects with 400 when the id is missing", async () => {
      await expect(
        postHandler(makeClientEvent({ body: { id: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when the game ID is missing", async () => {
      await expect(
        postHandler(makeClientEvent({ params: { id: "c1" }, body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("adds the game to the collection", async () => {
      const updated = { id: "c1", games: [{ id: "g1" }] };
      mocks.collectionAdd.mockResolvedValue(updated);

      const result = await postHandler(
        makeClientEvent({ params: { id: "c1" }, body: { id: "g1" } }),
      );

      expect(result).toEqual(updated);
      expect(mocks.collectionAdd).toHaveBeenCalledWith("g1", "c1", "user-1");
    });
  });

  describe("DELETE /api/v1/client/collection/[id]/entry", () => {
    it("rejects with 400 when the game ID is missing", async () => {
      await expect(
        deleteHandler(makeClientEvent({ params: { id: "c1" }, body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when the removal fails", async () => {
      mocks.collectionRemove.mockResolvedValue(false);
      await expect(
        deleteHandler(
          makeClientEvent({ params: { id: "c1" }, body: { id: "g1" } }),
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("removes the game from the collection", async () => {
      mocks.collectionRemove.mockResolvedValue(true);

      const result = await deleteHandler(
        makeClientEvent({ params: { id: "c1" }, body: { id: "g1" } }),
      );

      expect(result).toEqual({});
      expect(mocks.collectionRemove).toHaveBeenCalledWith("g1", "c1", "user-1");
    });
  });
});
