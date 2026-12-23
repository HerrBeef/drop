import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./versions.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  gameVersionFindMany: vi.fn(),
  gameRedistributableFindMany: vi.fn(),
  getVersionSize: vi.fn(),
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
    gameVersion: { findMany: mocks.gameVersionFindMany },
    gameRedistributable: { findMany: mocks.gameRedistributableFindMany },
  },
}));

vi.mock("~/server/internal/gamesize", () => ({
  default: { getVersionSize: mocks.getVersionSize },
}));

describe("GET /api/v1/client/game/[id]/versions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.getVersionSize.mockResolvedValue({ total: 1024 });
    mocks.gameRedistributableFindMany.mockResolvedValue([]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 when the previous query is invalid", async () => {
    await expect(
      handler(
        makeClientEvent({
          params: { id: "g1" },
          path: "/versions?previous=a&previous=b",
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns download options grouped by platform", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: "Version 1",
        versionPath: "/games/g1/v1",
        gameId: "g1",
        launches: [{ platform: "Windows", emulator: null }],
        setups: [],
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );

    expect(result).toEqual([
      {
        gameId: "g1",
        versionId: "v1",
        displayName: "Version 1",
        versionPath: "/games/g1/v1",
        platform: "Windows",
        requiredContent: [],
        requiredRedistributables: [],
        size: { total: 1024 },
      },
    ]);
    expect(mocks.gameVersionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { gameId: "g1" },
        orderBy: { versionIndex: "desc" },
      }),
    );
  });

  it("includes emulator required content with sizes", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: null,
        versionPath: null,
        gameId: "g1",
        launches: [
          {
            platform: "Linux",
            emulator: {
              gameVersion: {
                game: {
                  id: "g0",
                  mName: "Base Game",
                  mShortDescription: "Base",
                  mIconObjectId: "icon1",
                },
                versionId: "v0",
              },
            },
          },
        ],
        setups: [],
      },
    ]);
    mocks.getVersionSize.mockResolvedValue({ total: 512 });

    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions?previous=v0" }),
    );

    expect(result).toHaveLength(1);
    expect(result[0].requiredContent).toEqual([
      {
        gameId: "g0",
        versionId: "v0",
        name: "Base Game",
        iconObjectId: "icon1",
        shortDescription: "Base",
        size: { total: 512 },
      },
    ]);
    expect(mocks.getVersionSize).toHaveBeenCalledWith("v1", "v0");
  });

  it("returns an empty array when the game has no versions", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([]);
    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );
    expect(result).toEqual([]);
  });
});
