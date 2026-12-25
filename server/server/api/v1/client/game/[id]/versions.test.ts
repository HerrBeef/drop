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
        postInstallScripts: [],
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
        uninstallConfigurations: [],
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
        postInstallScripts: [],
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

  it("includes all host configs matching the download target", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: null,
        versionPath: "/games/g1/v1",
        gameId: "g1",
        launches: [{ platform: "Windows", emulator: null }],
        setups: [],
        postInstallScripts: [],
      },
    ]);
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
            {
              platform: "Linux",
              hostPlatform: "Linux",
              sourceType: "Url",
              downloadUrl: "https://example.com/runtime.tar.gz",
              objectId: null,
              sha256: null,
              size: null,
              installCommand: '"{file}"',
              installMode: "Native",
              detectionType: "File",
              detectionValue: "/usr/lib/runtime.so",
            },
          ],
        },
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );

    expect(result[0].requiredRedistributables).toHaveLength(1);
    expect(result[0].requiredRedistributables[0].platform).toMatchObject({
      platform: "Windows",
      hostPlatform: "Windows",
    });
    expect(result[0].requiredRedistributables[0].platforms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          platform: "Windows",
          hostPlatform: "Windows",
        }),
        expect.objectContaining({
          platform: "Windows",
          hostPlatform: "Linux",
        }),
      ]),
    );
    expect(result[0].requiredRedistributables[0].platforms).toHaveLength(2);
  });

  it("includes platforms that only have post-install scripts", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: null,
        versionPath: null,
        gameId: "g1",
        launches: [],
        setups: [],
        postInstallScripts: [{ platform: "Linux" }],
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );

    expect(result).toHaveLength(1);
    expect(result[0].platform).toBe("Linux");
  });

  it("exposes uninstallers without creating uninstall-only download options", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: null,
        versionPath: null,
        gameId: "g1",
        launches: [{ platform: "Linux", emulator: null }],
        setups: [],
        postInstallScripts: [],
        uninstallConfigurations: [
          {
            uninstallId: "u1",
            command: "./uninstall.sh",
            platform: "Linux",
            hostPlatform: "Linux",
            installMode: "Native",
            versionId: "v1",
          },
          {
            uninstallId: "u2",
            command: '"uninstall.exe" /S',
            platform: "Windows",
            hostPlatform: "Linux",
            installMode: "ProtonPrefix",
            versionId: "v1",
          },
        ],
      },
      {
        versionId: "v2",
        displayName: null,
        versionPath: null,
        gameId: "g1",
        launches: [],
        setups: [],
        postInstallScripts: [],
        uninstallConfigurations: [
          {
            uninstallId: "u3",
            command: "exit 0",
            platform: "Windows",
            hostPlatform: "Windows",
            installMode: "Native",
            versionId: "v2",
          },
        ],
      },
    ]);

    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );

    expect(result).toHaveLength(1);
    expect(result[0].versionId).toBe("v1");
    expect(result[0].platform).toBe("Linux");
    expect(result[0].uninstallConfigurations).toEqual([
      expect.objectContaining({ uninstallId: "u1", platform: "Linux" }),
    ]);
  });

  it("returns an empty array when the game has no versions", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([]);
    const result = await handler(
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );
    expect(result).toEqual([]);
  });

  it("includes native package format metadata in download options", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([
      {
        versionId: "v1",
        displayName: null,
        versionPath: null,
        gameId: "g1",
        launches: [{ platform: "Linux", emulator: null }],
        setups: [],
        postInstallScripts: [],
      },
    ]);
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
      makeClientEvent({ params: { id: "g1" }, path: "/versions" }),
    );

    expect(result[0].requiredRedistributables[0].platform).toMatchObject({
      installCommand: "",
      installMode: "Native",
      packageFormat: "Tar",
      detectionValue: "{redist_dir}/lib/runtime.so",
    });
  });
});
