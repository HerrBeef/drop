import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./manifest.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  createDownloadManifestDetails: vi.fn(),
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

vi.mock("~/server/internal/library/manifest/index", () => ({
  createDownloadManifestDetails: mocks.createDownloadManifestDetails,
}));

describe("GET /api/v1/client/game/manifest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ path: "/manifest?version=v1" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the version query is missing", async () => {
    await expect(
      handler(makeClientEvent({ path: "/manifest" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates a manifest for the requested version", async () => {
    const manifest = { files: [], version: "v1" };
    mocks.createDownloadManifestDetails.mockResolvedValue(manifest);

    const result = await handler(
      makeClientEvent({
        path: "/manifest?version=v1&previous=v0&refresh=true",
      }),
    );

    expect(result).toEqual(manifest);
    expect(mocks.createDownloadManifestDetails).toHaveBeenCalledWith(
      "v1",
      "v0",
      true,
    );
  });

  it("defaults refresh to false", async () => {
    mocks.createDownloadManifestDetails.mockResolvedValue({});
    await handler(makeClientEvent({ path: "/manifest?version=v1" }));
    expect(mocks.createDownloadManifestDetails).toHaveBeenCalledWith(
      "v1",
      undefined,
      false,
    );
  });
});
