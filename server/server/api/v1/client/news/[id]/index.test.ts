import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  newsFetchById: vi.fn(),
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

vi.mock("~/server/internal/news", () => ({
  default: { fetchById: mocks.newsFetchById },
}));

describe("GET /api/v1/client/news/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "n1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the news ID is missing", async () => {
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the news article", async () => {
    const news = { id: "n1", title: "Hello" };
    mocks.newsFetchById.mockResolvedValue(news);

    const result = await handler(makeClientEvent({ params: { id: "n1" } }));

    expect(result).toEqual(news);
    expect(mocks.newsFetchById).toHaveBeenCalledWith("n1");
  });

  it("rejects with 404 when the article does not exist", async () => {
    mocks.newsFetchById.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
