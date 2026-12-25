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
    expect(result.uninstallConfigurations).toEqual([]);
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

  it("returns every host configuration for a target platform", async () => {
    mocks.gameVersionFindUnique.mockResolvedValue({
      versionId: "v1",
      gameId: "g1",
      launches: [],
      setups: [],
    });
    mocks.gameRedistributableFindMany.mockResolvedValue([
      {
        required: true,
        redistributable: {
          id: "r1",
          name: "Runtime",
          version: "1",
          publisher: "Publisher",
          description: "Description",
          platforms: [
            {
              platform: "Windows",
              hostPlatform: "Windows",
              sourceType: "Url",
              downloadUrl: "https://example.com/runtime.exe",
              objectId: null,
              sha256: null,
              size: null,
              installCommand: '"{file}" /quiet',
              installMode: "Native",
              detectionType: "File",
              detectionValue: "C:\\runtime.dll",
            },
            {
              platform: "Windows",
              hostPlatform: "Linux",
              sourceType: "Url",
              downloadUrl: "https://example.com/runtime.exe",
              objectId: null,
              sha256: null,
              size: null,
              installCommand: '"{file}" /quiet',
              installMode: "ProtonPrefix",
              detectionType: "ProtonFile",
              detectionValue: "C:\\runtime.dll",
            },
          ],
        },
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result.redistributables[0].platforms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          platform: "Windows",
          hostPlatform: "Windows",
          installMode: "Native",
        }),
        expect.objectContaining({
          platform: "Windows",
          hostPlatform: "Linux",
          installMode: "ProtonPrefix",
        }),
      ]),
    );
  });

  it("includes ordered post-install scripts", async () => {
    const postInstallScripts = [
      {
        scriptId: "script-1",
        command: "reg add HKCU\\Software\\Example /v Enabled /d 1 /f",
        platform: "Windows",
        hostPlatform: "Linux",
        installMode: "ProtonPrefix",
        position: 0,
        required: true,
        versionId: "v1",
      },
    ];
    mocks.gameVersionFindUnique.mockResolvedValue({
      versionId: "v1",
      gameId: "g1",
      launches: [],
      setups: [],
      postInstallScripts,
    });

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result.postInstallScripts).toEqual(postInstallScripts);
    expect(mocks.gameVersionFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          postInstallScripts: { orderBy: { position: "asc" } },
        }),
      }),
    );
  });

  it("includes uninstall configurations", async () => {
    const uninstallConfigurations = [
      {
        uninstallId: "uninstall-1",
        command: '"uninstall.exe" /S',
        platform: "Windows",
        hostPlatform: "Linux",
        installMode: "ProtonPrefix",
        versionId: "v1",
      },
    ];
    mocks.gameVersionFindUnique.mockResolvedValue({
      versionId: "v1",
      gameId: "g1",
      launches: [],
      setups: [],
      uninstallConfigurations,
    });

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result.uninstallConfigurations).toEqual(uninstallConfigurations);
    expect(mocks.gameVersionFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({ uninstallConfigurations: true }),
      }),
    );
  });

  it("includes native package format metadata", async () => {
    mocks.gameVersionFindUnique.mockResolvedValue({
      versionId: "v1",
      gameId: "g1",
      launches: [],
      setups: [],
    });
    mocks.gameRedistributableFindMany.mockResolvedValue([
      {
        required: true,
        redistributable: {
          id: "r1",
          name: "Runtime",
          version: "1",
          publisher: "Publisher",
          description: "Description",
          platforms: [
            {
              platform: "Linux",
              hostPlatform: "Linux",
              sourceType: "Url",
              downloadUrl: "https://example.com/runtime.tar.gz",
              objectId: null,
              sha256: "a".repeat(64),
              size: null,
              installCommand: "",
              installMode: "Native",
              packageFormat: "Tar",
              detectionType: "File",
              detectionValue: "{redist_dir}/lib/runtime.so",
            },
          ],
        },
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1", versionid: "v1" } }),
    );

    expect(result.redistributables[0].platforms[0]).toMatchObject({
      installCommand: "",
      installMode: "Native",
      packageFormat: "Tar",
      detectionValue: "{redist_dir}/lib/runtime.so",
    });
  });
});
