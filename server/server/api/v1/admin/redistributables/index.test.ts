import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";

import listHandler from "~/server/api/v1/admin/redistributables/index.get";
import createHandler from "~/server/api/v1/admin/redistributables/index.post";
import getHandler from "~/server/api/v1/admin/redistributables/[id]/index.get";
import deleteHandler from "~/server/api/v1/admin/redistributables/[id]/index.delete";
import gameListHandler from "~/server/api/v1/admin/game/[id]/redistributables/index.get";
import gameSetHandler from "~/server/api/v1/admin/game/[id]/redistributables/index.put";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  redistributableFindMany: vi.fn(),
  redistributableFindUnique: vi.fn(),
  redistributableCreate: vi.fn(),
  redistributableUpdate: vi.fn(),
  redistributableDelete: vi.fn(),
  redistributableCount: vi.fn(),
  platformDelete: vi.fn(),
  platformUpdate: vi.fn(),
  platformCreate: vi.fn(),
  gameFindUnique: vi.fn(),
  gameRedistributableFindMany: vi.fn(),
  gameRedistributableDeleteMany: vi.fn(),
  gameRedistributableUpsert: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    redistributable: {
      findMany: mocks.redistributableFindMany,
      findUnique: mocks.redistributableFindUnique,
      create: mocks.redistributableCreate,
      update: mocks.redistributableUpdate,
      delete: mocks.redistributableDelete,
      count: mocks.redistributableCount,
    },
    redistributablePlatform: {
      delete: mocks.platformDelete,
      update: mocks.platformUpdate,
      create: mocks.platformCreate,
    },
    game: {
      findUnique: mocks.gameFindUnique,
    },
    gameRedistributable: {
      findMany: mocks.gameRedistributableFindMany,
      deleteMany: mocks.gameRedistributableDeleteMany,
      upsert: mocks.gameRedistributableUpsert,
    },
  },
}));

const mockRedistributable = {
  id: "redist-1",
  name: "VC++ 2015-2022",
  description: "Microsoft Visual C++ Redistributable",
  version: "14.38.33135",
  publisher: "Microsoft",
  category: "runtime",
  notes: "",
  templateId: null,
  templateVersion: null,
  templateUrl: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  platforms: [
    {
      id: "plat-1",
      redistributableId: "redist-1",
      platform: "Windows",
      hostPlatform: "Windows",
      sourceType: "Url",
      objectId: null,
      downloadUrl: "https://aka.ms/vs/17/release/VC_redist.x64.exe",
      sha256: "abc123",
      size: 25000000n,
      installCommand: "{file} /quiet /norestart",
      installMode: "Native",
      detectionType: "File",
      detectionValue: "C:\\Windows\\System32\\msvcp140.dll",
    },
  ],
};

describe("GET /api/v1/admin/redistributables", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns list of redistributables", async () => {
    mocks.redistributableFindMany.mockResolvedValue([mockRedistributable]);

    const result = await listHandler(makeEvent({}));

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("VC++ 2015-2022");
    expect(mocks.redistributableFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({ platforms: true }),
        orderBy: { name: "asc" },
      }),
    );
  });
});

describe("POST /api/v1/admin/redistributables", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects unauthorized with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: { name: "Test" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a redistributable with platforms", async () => {
    mocks.redistributableCreate.mockResolvedValue(mockRedistributable);

    const result = await createHandler(
      makeEvent({
        body: {
          name: "VC++ 2015-2022",
          description: "Microsoft Visual C++ Redistributable",
          version: "14.38.33135",
          publisher: "Microsoft",
          platforms: [
            {
              platform: "windows",
              sourceType: "url",
              downloadUrl: "https://aka.ms/vs/17/release/VC_redist.x64.exe",
              sha256: "abc123",
              installCommand: "{file} /quiet /norestart",
              detectionType: "file",
              detectionValue: "C:\\Windows\\System32\\msvcp140.dll",
            },
          ],
        },
      }),
    );

    expect(result.name).toBe("VC++ 2015-2022");
    expect(mocks.redistributableCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "VC++ 2015-2022",
          platforms: expect.objectContaining({
            create: expect.arrayContaining([
              expect.objectContaining({
                platform: "Windows",
                hostPlatform: "Windows",
                sourceType: "Url",
              }),
            ]),
          }),
        }),
      }),
    );
  });

  it("creates a built-in native Linux package config", async () => {
    mocks.redistributableCreate.mockResolvedValue(mockRedistributable);

    await createHandler(
      makeEvent({
        body: {
          name: "Native runtime",
          platforms: [
            {
              platform: "linux",
              hostPlatform: "linux",
              sourceType: "url",
              downloadUrl: "https://example.com/runtime.tar.gz",
              sha256: "a".repeat(64),
              packageFormat: "tar",
              detectionType: "file",
              detectionValue: "{redist_dir}/usr/lib/libruntime.so",
            },
          ],
        },
      }),
    );

    expect(mocks.redistributableCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platforms: expect.objectContaining({
            create: expect.arrayContaining([
              expect.objectContaining({
                platform: "Linux",
                hostPlatform: "Linux",
                packageFormat: "Tar",
                installCommand: "",
              }),
            ]),
          }),
        }),
      }),
    );
  });

  it("requires a hash for built-in package formats", async () => {
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "Native runtime",
            platforms: [
              {
                platform: "linux",
                hostPlatform: "linux",
                sourceType: "url",
                downloadUrl: "https://example.com/runtime.tar.gz",
                packageFormat: "tar",
                detectionType: "file",
                detectionValue: "{redist_dir}/usr/lib/libruntime.so",
              },
            ],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.redistributableCreate).not.toHaveBeenCalled();
  });

  it("requires a download location for built-in package formats", async () => {
    await expect(
      createHandler(
        makeEvent({
          body: {
            name: "Native runtime",
            platforms: [
              {
                platform: "linux",
                hostPlatform: "linux",
                sourceType: "url",
                sha256: "a".repeat(64),
                packageFormat: "tar",
                detectionType: "file",
                detectionValue: "{redist_dir}/usr/lib/libruntime.so",
              },
            ],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.redistributableCreate).not.toHaveBeenCalled();
  });

  it("creates separate configs for different host platforms", async () => {
    mocks.redistributableCreate.mockResolvedValue(mockRedistributable);

    await createHandler(
      makeEvent({
        body: {
          name: "VC++ 2015-2022",
          platforms: [
            {
              platform: "windows",
              hostPlatform: "windows",
              sourceType: "url",
              downloadUrl: "https://example.com/vc.exe",
              installCommand: '"{file}" /quiet',
              installMode: "native",
              detectionType: "registry",
              detectionValue: "HKLM\\Software\\VC",
            },
            {
              platform: "windows",
              hostPlatform: "linux",
              sourceType: "url",
              downloadUrl: "https://example.com/vc.exe",
              installCommand: '"{file}" /quiet',
              installMode: "proton-prefix",
              detectionType: "proton-file",
              detectionValue: "C:\\windows\\system32\\msvcp140.dll",
            },
          ],
        },
      }),
    );

    expect(mocks.redistributableCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          platforms: expect.objectContaining({
            create: expect.arrayContaining([
              expect.objectContaining({
                platform: "Windows",
                hostPlatform: "Windows",
                installMode: "Native",
              }),
              expect.objectContaining({
                platform: "Windows",
                hostPlatform: "Linux",
                installMode: "ProtonPrefix",
                detectionType: "ProtonFile",
              }),
            ]),
          }),
        }),
      }),
    );
  });

  it("creates a redistributable without platforms", async () => {
    mocks.redistributableCreate.mockResolvedValue({
      ...mockRedistributable,
      platforms: [],
    });

    const result = await createHandler(
      makeEvent({ body: { name: "Simple Redist" } }),
    );

    expect(result).toBeDefined();
    expect(mocks.redistributableCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Simple Redist",
          platforms: { create: [] },
        }),
      }),
    );
  });
});

describe("GET /api/v1/admin/redistributables/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("returns 404 when not found", async () => {
    mocks.redistributableFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nonexistent" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns redistributable with games", async () => {
    mocks.redistributableFindUnique.mockResolvedValue({
      ...mockRedistributable,
      games: [],
    });

    const result = await getHandler(makeEvent({ params: { id: "redist-1" } }));

    expect(result.id).toBe("redist-1");
    expect(result.name).toBe("VC++ 2015-2022");
  });
});

describe("DELETE /api/v1/admin/redistributables/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("returns 404 when not found", async () => {
    mocks.redistributableFindUnique.mockResolvedValue(null);
    await expect(
      deleteHandler(makeEvent({ params: { id: "nonexistent" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("deletes redistributable", async () => {
    mocks.redistributableFindUnique.mockResolvedValue(mockRedistributable);
    mocks.redistributableDelete.mockResolvedValue(mockRedistributable);

    const result = await deleteHandler(
      makeEvent({ params: { id: "redist-1" } }),
    );

    expect(result).toEqual({ success: true });
    expect(mocks.redistributableDelete).toHaveBeenCalledWith({
      where: { id: "redist-1" },
    });
  });
});

describe("GET /api/v1/admin/game/[id]/redistributables", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.gameFindUnique.mockResolvedValue({ id: "game-1" });
  });

  it("returns 404 when game not found", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      gameListHandler(makeEvent({ params: { id: "nonexistent" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns game redistributables", async () => {
    mocks.gameRedistributableFindMany.mockResolvedValue([
      {
        gameId: "game-1",
        redistributableId: "redist-1",
        required: true,
        redistributable: mockRedistributable,
      },
    ]);

    const result = await gameListHandler(
      makeEvent({ params: { id: "game-1" } }),
    );

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("VC++ 2015-2022");
    expect(result[0].required).toBe(true);
  });
});

describe("PUT /api/v1/admin/game/[id]/redistributables", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.gameFindUnique.mockResolvedValue({ id: "game-1" });
  });

  it("returns 404 when game not found", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      gameSetHandler(
        makeEvent({
          params: { id: "nonexistent" },
          body: { redistributables: [] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns 400 when redistributable not found", async () => {
    mocks.redistributableCount.mockResolvedValue(0);
    await expect(
      gameSetHandler(
        makeEvent({
          params: { id: "game-1" },
          body: {
            redistributables: [{ redistributableId: "nonexistent" }],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("sets game redistributables", async () => {
    mocks.redistributableCount.mockResolvedValue(1);
    mocks.gameRedistributableFindMany.mockResolvedValue([
      {
        gameId: "game-1",
        redistributableId: "redist-1",
        required: true,
        redistributable: mockRedistributable,
      },
    ]);

    const result = await gameSetHandler(
      makeEvent({
        params: { id: "game-1" },
        body: {
          redistributables: [{ redistributableId: "redist-1", required: true }],
        },
      }),
    );

    expect(mocks.gameRedistributableUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          gameId_redistributableId: {
            gameId: "game-1",
            redistributableId: "redist-1",
          },
        },
      }),
    );
    expect(result).toHaveLength(1);
  });

  it("clears all redistributables with empty array", async () => {
    mocks.gameRedistributableFindMany.mockResolvedValue([]);

    await gameSetHandler(
      makeEvent({
        params: { id: "game-1" },
        body: { redistributables: [] },
      }),
    );

    expect(mocks.gameRedistributableDeleteMany).toHaveBeenCalledWith({
      where: {
        gameId: "game-1",
        redistributableId: { notIn: [] },
      },
    });
  });
});
