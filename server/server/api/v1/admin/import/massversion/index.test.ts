import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindMany: vi.fn(),
  fetchUnimportedGameVersions: vi.fn(),
  fetchUnimportedVersionInformation: vi.fn(),
  importVersion: vi.fn(),
  taskCreate: vi.fn(),
  wrapTaskContext: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
  aclManager: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findMany: mocks.gameFindMany },
  },
}));

vi.mock("~/server/internal/library", () => ({
  libraryManager: {
    fetchUnimportedGameVersions: mocks.fetchUnimportedGameVersions,
    fetchUnimportedVersionInformation: mocks.fetchUnimportedVersionInformation,
    importVersion: mocks.importVersion,
  },
}));

vi.mock("~/server/internal/tasks", () => ({
  taskHandler: { create: mocks.taskCreate },
  wrapTaskContext: mocks.wrapTaskContext,
}));

describe("GET /api/v1/admin/import/massversion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns only games with unimported versions", async () => {
    mocks.gameFindMany.mockResolvedValue([
      {
        id: "g1",
        mName: "Game 1",
        mIconObjectId: "icon1",
        versions: [{ versionPath: "/games/g1/v1" }],
        unimportedGameVersions: [],
        libraryId: "lib1",
        libraryPath: "/games/g1",
      },
      {
        id: "g2",
        mName: "Game 2",
        mIconObjectId: "icon2",
        versions: [],
        unimportedGameVersions: [],
        libraryId: "lib1",
        libraryPath: "/games/g2",
      },
    ]);
    mocks.fetchUnimportedGameVersions.mockImplementation(
      (_lib: string, path: string) =>
        Promise.resolve(path === "/games/g1" ? [{ versionName: "2.0" }] : []),
    );

    const result = await getHandler(makeEvent({}));

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "g1",
      name: "Game 1",
      icon: "icon1",
      versions: [{ versionName: "2.0" }],
    });
  });

  it("returns an empty array when nothing is unimported", async () => {
    mocks.gameFindMany.mockResolvedValue([]);
    const result = await getHandler(makeEvent({}));
    expect(result).toEqual([]);
  });
});

describe("POST /api/v1/admin/import/massversion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.wrapTaskContext.mockImplementation((ctx: unknown) => ctx);
  });

  const validBody = {
    versions: [
      {
        id: "g1",
        version: { type: "local", identifier: "v1", name: "Version 1" },
      },
    ],
  };

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      postHandler(makeEvent({ body: { versions: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates a mass-import task", async () => {
    mocks.taskCreate.mockResolvedValue("task-1");

    const result = await postHandler(makeEvent({ body: validBody }));

    expect(result).toEqual({ taskId: "task-1" });
    expect(mocks.taskCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "mass-import",
        taskGroup: "import:version",
      }),
    );
  });

  it("skips versions without preload information", async () => {
    let runFn: ((ctx: unknown) => Promise<void>) | undefined;
    mocks.taskCreate.mockImplementation((args: { run: never }) => {
      runFn = args.run;
      return Promise.resolve("task-1");
    });
    mocks.fetchUnimportedVersionInformation.mockResolvedValue(null);

    await postHandler(makeEvent({ body: validBody }));

    const logger = { warn: vi.fn(), info: vi.fn() };
    const progress = vi.fn();
    await runFn!({ progress, logger, addAction: vi.fn() });

    expect(logger.warn).toHaveBeenCalled();
    expect(mocks.importVersion).not.toHaveBeenCalled();
  });

  it("imports versions with launches and reports progress", async () => {
    let runFn: ((ctx: unknown) => Promise<void>) | undefined;
    mocks.taskCreate.mockImplementation((args: { run: never }) => {
      runFn = args.run;
      return Promise.resolve("task-1");
    });
    mocks.fetchUnimportedVersionInformation.mockResolvedValue([
      { platform: "Windows", filename: "game.exe" },
    ]);
    mocks.importVersion.mockResolvedValue("subtask-1");

    await postHandler(makeEvent({ body: validBody }));

    const logger = { warn: vi.fn(), info: vi.fn() };
    const progress = vi.fn();
    await runFn!({ progress, logger, addAction: vi.fn() });

    expect(mocks.importVersion).toHaveBeenCalledWith(
      "g1",
      validBody.versions[0].version,
      expect.objectContaining({
        launches: [{ platform: "Windows", launch: "game.exe", name: "Play" }],
        setups: [],
        onlySetup: false,
      }),
      expect.anything(),
    );
    expect(progress).toHaveBeenCalledWith(100);
  });

  it("imports setup-mode versions as setups", async () => {
    let runFn: ((ctx: unknown) => Promise<void>) | undefined;
    mocks.taskCreate.mockImplementation((args: { run: never }) => {
      runFn = args.run;
      return Promise.resolve("task-1");
    });
    mocks.fetchUnimportedVersionInformation.mockResolvedValue([
      { platform: "Linux", filename: "setup.sh" },
    ]);
    mocks.importVersion.mockResolvedValue("subtask-1");

    await postHandler(
      makeEvent({
        body: {
          versions: [
            {
              id: "g1",
              version: { type: "local", identifier: "v1", name: "V1" },
              setupMode: true,
            },
          ],
        },
      }),
    );

    const logger = { warn: vi.fn(), info: vi.fn() };
    await runFn!({ progress: vi.fn(), logger, addAction: vi.fn() });

    expect(mocks.importVersion).toHaveBeenCalledWith(
      "g1",
      expect.anything(),
      expect.objectContaining({
        launches: [],
        setups: [
          {
            platform: "Linux",
            hostPlatform: "Linux",
            installMode: "Native",
            launch: "setup.sh",
          },
        ],
        onlySetup: true,
      }),
      expect.anything(),
    );
  });
});
