import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  depotFindMany: vi.fn(),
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
    depot: { findMany: mocks.depotFindMany },
  },
}));

describe("GET /api/v1/client/depots", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the depot endpoints", async () => {
    const depots = [{ endpoint: "https://depot1.example" }];
    mocks.depotFindMany.mockResolvedValue(depots);

    const result = await handler(makeClientEvent({}));

    expect(result).toEqual(depots);
    expect(mocks.depotFindMany).toHaveBeenCalledWith({
      select: { endpoint: true },
    });
  });
});
