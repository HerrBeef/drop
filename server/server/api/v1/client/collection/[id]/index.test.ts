import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  fetchCollection: vi.fn(),
  deleteCollection: vi.fn(),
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
    fetchCollection: mocks.fetchCollection,
    deleteCollection: mocks.deleteCollection,
  },
}));

describe("GET /api/v1/client/collection/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 404 when the collection does not exist", async () => {
    mocks.fetchCollection.mockResolvedValue(null);
    await expect(
      getHandler(makeClientEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 403 when the collection belongs to another user", async () => {
    mocks.fetchCollection.mockResolvedValue({ id: "c1", userId: "user-2" });
    await expect(
      getHandler(makeClientEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns the collection when owned by the user", async () => {
    const collection = { id: "c1", userId: "user-1", name: "Favorites" };
    mocks.fetchCollection.mockResolvedValue(collection);

    const result = await getHandler(makeClientEvent({ params: { id: "c1" } }));

    expect(result).toEqual(collection);
  });
});

describe("DELETE /api/v1/client/collection/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  it("rejects with 404 when the collection does not exist", async () => {
    mocks.fetchCollection.mockResolvedValue(null);
    await expect(
      deleteHandler(makeClientEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 403 when the collection belongs to another user", async () => {
    mocks.fetchCollection.mockResolvedValue({ id: "c1", userId: "user-2" });
    await expect(
      deleteHandler(makeClientEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.deleteCollection).not.toHaveBeenCalled();
  });

  it("deletes the collection when owned by the user", async () => {
    mocks.fetchCollection.mockResolvedValue({ id: "c1", userId: "user-1" });
    mocks.deleteCollection.mockResolvedValue(undefined);

    const result = await deleteHandler(
      makeClientEvent({ params: { id: "c1" } }),
    );

    expect(result).toEqual({ success: true });
    expect(mocks.deleteCollection).toHaveBeenCalledWith("c1");
  });
});
