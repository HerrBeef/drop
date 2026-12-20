import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  newsFetch: vi.fn(),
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
  default: { fetch: mocks.newsFetch },
}));

describe("GET /api/v1/client/news", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.newsFetch.mockResolvedValue([]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ path: "/api/v1/client/news" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("fetches news with parsed options", async () => {
    const news = [{ id: "n1", title: "Hello" }];
    mocks.newsFetch.mockResolvedValue(news);

    const result = await handler(
      makeClientEvent({
        path: "/api/v1/client/news?limit=10&skip=20&order=asc",
      }),
    );

    expect(result).toEqual(news);
    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ take: 10, skip: 20, orderBy: "asc" }),
    );
  });

  it("rejects with 400 for an invalid order", async () => {
    await expect(
      handler(makeClientEvent({ path: "/api/v1/client/news?order=sideways" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("passes tag filters to the news manager", async () => {
    await handler(
      makeClientEvent({ path: "/api/v1/client/news?tags=a&tags=b" }),
    );
    expect(mocks.newsFetch).toHaveBeenCalledWith(
      expect.objectContaining({ tags: ["a", "b"] }),
    );
  });
});
