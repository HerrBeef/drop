import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import patchHandler from "./index.patch";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindUnique: vi.fn(),
  gameVersionFindMany: vi.fn(),
  gameVersionUpdateMany: vi.fn(),
  transaction: vi.fn(),
  deleteGameVersion: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findUnique: mocks.gameFindUnique },
    gameVersion: {
      findMany: mocks.gameVersionFindMany,
      updateMany: mocks.gameVersionUpdateMany,
    },
    $transaction: mocks.transaction,
  },
}));

vi.mock("~/server/internal/library", () => ({
  default: { deleteGameVersion: mocks.deleteGameVersion },
}));

describe("GET /api/v1/admin/game/[id]/versions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns the game versions with launches", async () => {
    const versions = [
      {
        versionId: "v1",
        displayName: "Version 1",
        versionPath: "/games/g1/v1",
        launches: [
          { launchId: "l1", command: "run", name: "Play", platform: "windows" },
        ],
      },
    ];
    mocks.gameFindUnique.mockResolvedValue({ versions });

    const result = await getHandler(makeEvent({ params: { id: "g1" } }));

    expect(result).toEqual(versions);
    expect(mocks.gameFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "g1" } }),
    );
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("PATCH /api/v1/admin/game/[id]/versions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.transaction.mockImplementation((queries: unknown[]) =>
      Promise.all(queries),
    );
    mocks.gameVersionUpdateMany.mockResolvedValue({ count: 1 });
  });

  const baseVersion = {
    versionId: "base",
    versionIndex: 0,
    delta: false,
    launches: [{ platform: "windows" }],
  };
  const deltaVersion = {
    versionId: "delta",
    versionIndex: 1,
    delta: true,
    launches: [{ platform: "windows" }],
  };

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      patchHandler(makeEvent({ params: { id: "g1" }, body: { versions: [] } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when versions is not an array", async () => {
    await expect(
      patchHandler(
        makeEvent({ params: { id: "g1" }, body: { versions: "v1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reorders versions and persists the new indices", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([baseVersion, deltaVersion]);

    const result = await patchHandler(
      makeEvent({
        params: { id: "g1" },
        body: { versions: ["base", "delta"] },
      }),
    );

    expect(result).toEqual(["base", "delta"]);
    expect(mocks.gameVersionUpdateMany).toHaveBeenCalledTimes(2);
    expect(mocks.gameVersionUpdateMany).toHaveBeenNthCalledWith(1, {
      where: { gameId: "g1", versionId: "base" },
      data: { versionIndex: 0 },
    });
    expect(mocks.gameVersionUpdateMany).toHaveBeenNthCalledWith(2, {
      where: { gameId: "g1", versionId: "delta" },
      data: { versionIndex: 1 },
    });
    expect(mocks.transaction).toHaveBeenCalled();
  });

  it("rejects with 400 when a delta version has no base version before it", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([baseVersion, deltaVersion]);

    await expect(
      patchHandler(
        makeEvent({
          params: { id: "g1" },
          body: { versions: ["delta", "base"] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects with 500 when duplicate version ids yield mismatched counts", async () => {
    mocks.gameVersionFindMany.mockResolvedValue([baseVersion]);

    await expect(
      patchHandler(
        makeEvent({
          params: { id: "g1" },
          body: { versions: ["base", "base"] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 500 });
  });
});

describe("DELETE /api/v1/admin/game/[id]/versions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(
        makeEvent({ params: { id: "g1" }, body: { version: "v1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the version via the library manager", async () => {
    mocks.deleteGameVersion.mockResolvedValue(undefined);

    const result = await deleteHandler(
      makeEvent({ params: { id: "g1" }, body: { version: "v1" } }),
    );

    expect(result).toEqual({});
    expect(mocks.deleteGameVersion).toHaveBeenCalledWith("g1", "v1");
  });

  it("rejects with 400 when the version is missing", async () => {
    await expect(
      deleteHandler(makeEvent({ params: { id: "g1" }, body: {} })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
