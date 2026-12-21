import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  fetchCollections: vi.fn(),
  collectionCreate: vi.fn(),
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
    fetchCollections: mocks.fetchCollections,
    collectionCreate: mocks.collectionCreate,
  },
}));

describe("client collections", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  describe("GET /api/v1/client/collection", () => {
    it("rejects unauthenticated requests with 403", async () => {
      mocks.fetchClientCertificate.mockResolvedValue(null);
      await expect(getHandler(makeClientEvent({}))).rejects.toMatchObject({
        statusCode: 403,
      });
    });

    it("returns the user's collections", async () => {
      const collections = [{ id: "c1", name: "Favorites" }];
      mocks.fetchCollections.mockResolvedValue(collections);

      const result = await getHandler(makeClientEvent({}));

      expect(result).toEqual(collections);
      expect(mocks.fetchCollections).toHaveBeenCalledWith("user-1");
    });
  });

  describe("POST /api/v1/client/collection", () => {
    it("rejects with 400 when the name is missing", async () => {
      await expect(
        postHandler(makeClientEvent({ body: {} })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("creates a collection for the user", async () => {
      const created = { id: "c1", name: "Favorites", userId: "user-1" };
      mocks.collectionCreate.mockResolvedValue(created);

      const result = await postHandler(
        makeClientEvent({ body: { name: "Favorites" } }),
      );

      expect(result).toEqual(created);
      expect(mocks.collectionCreate).toHaveBeenCalledWith(
        "Favorites",
        "user-1",
      );
    });
  });
});
