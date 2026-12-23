import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  gameVersionFindUnique: vi.fn(),
  gameRedistributableFindMany: vi.fn(),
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
    gameVersion: { findUnique: mocks.gameVersionFindUnique },
    gameRedistributable: { findMany: mocks.gameRedistributableFindMany },
  },
}));

describe("GET /api/v1/client/game/[id]/version/[versionid]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.gameRedistributableFindMany.mockResolvedValue([]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "g1", versionid: "v1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when params are missing", async () => {
    await expect(
      handler(makeClientEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the version does not exist", async () => {
    mocks.gameVersionFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "g1", versionid: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns the version with launches and setups", async () => {
    const version = {
      versionId: "v1",
      gameId: "g1",
      launches: [{ launchId: "l1", emulator: null }],
      setups: [{ launchId: "s1", emulator: null }],
    };
    mocks.gameVersionFindUnique.mockResolvedValue(version);

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result).toMatchObject({ versionId: "v1", gameId: "g1" });
    expect(result.launches).toHaveLength(1);
    expect(mocks.gameVersionFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { versionId: "v1" } }),
    );
  });

  it("maps emulator game versions to game ids", async () => {
    mocks.gameVersionFindUnique.mockResolvedValue({
      versionId: "v1",
      gameId: "g1",
      launches: [
        {
          launchId: "l1",
          emulator: { gameVersion: { game: { id: "g0" } } },
        },
      ],
      setups: [],
    });

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result.launches[0].emulator).toMatchObject({ gameId: "g0" });
    expect(result.launches[0].emulator?.gameVersion).toBeUndefined();
  });
});
