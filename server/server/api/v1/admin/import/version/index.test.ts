import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import postHandler from "./index.post";
import preloadHandler from "./preload.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindUnique: vi.fn(),
  fetchUnimportedGameVersions: vi.fn(),
  fetchUnimportedVersionInformation: vi.fn(),
  importVersion: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findUnique: mocks.gameFindUnique },
  },
}));

vi.mock("~/server/internal/library", () => ({
  default: {
    fetchUnimportedGameVersions: mocks.fetchUnimportedGameVersions,
    fetchUnimportedVersionInformation: mocks.fetchUnimportedVersionInformation,
    importVersion: mocks.importVersion,
  },
}));

describe("admin import version endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  describe("GET /api/v1/admin/import/version", () => {
    it("rejects with 400 when the id query is missing", async () => {
      await expect(
        getHandler(makeEvent({ path: "/import/version" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 404 when the game does not exist", async () => {
      mocks.gameFindUnique.mockResolvedValue(null);
      await expect(
        getHandler(makeEvent({ path: "/import/version?id=nope" })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("rejects with 404 when the game has no library", async () => {
      mocks.gameFindUnique.mockResolvedValue({ libraryId: null });
      await expect(
        getHandler(makeEvent({ path: "/import/version?id=g1" })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("rejects with 400 when no unimported versions are found", async () => {
      mocks.gameFindUnique.mockResolvedValue({
        libraryId: "lib1",
        libraryPath: "/games/g1",
        type: "Game",
      });
      mocks.fetchUnimportedGameVersions.mockResolvedValue(null);

      await expect(
        getHandler(makeEvent({ path: "/import/version?id=g1" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("returns unimported versions with the game type", async () => {
      mocks.gameFindUnique.mockResolvedValue({
        libraryId: "lib1",
        libraryPath: "/games/g1",
        type: "Game",
      });
      const versions = [{ versionName: "1.0" }];
      mocks.fetchUnimportedGameVersions.mockResolvedValue(versions);

      const result = await getHandler(
        makeEvent({ path: "/import/version?id=g1" }),
      );

      expect(result).toEqual({ versions, type: "Game" });
      expect(mocks.fetchUnimportedGameVersions).toHaveBeenCalledWith(
        "lib1",
        "/games/g1",
      );
    });
  });

  describe("POST /api/v1/admin/import/version", () => {
    const validBody = {
      id: "g1",
      version: { type: "local", identifier: "v1", name: "Version 1" },
      launches: [{ platform: "Windows", name: "Play", launch: "game.exe" }],
      setups: [],
    };

    it("rejects with 400 when the body is invalid", async () => {
      await expect(
        postHandler(makeEvent({ body: { id: "g1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when the import fails", async () => {
      mocks.importVersion.mockResolvedValue(null);
      await expect(
        postHandler(makeEvent({ body: validBody })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("imports the version and returns the task id", async () => {
      mocks.importVersion.mockResolvedValue("task-1");

      const result = await postHandler(makeEvent({ body: validBody }));

      expect(result).toEqual({ taskId: "task-1" });
      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({ id: "g1" }),
      );
    });

    it("applies defaults for onlySetup, delta and requiredContent", async () => {
      mocks.importVersion.mockResolvedValue("task-1");

      await postHandler(makeEvent({ body: validBody }));

      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({
          onlySetup: false,
          delta: false,
          postInstallScripts: [],
          uninstallConfigurations: [],
          requiredContent: [],
        }),
      );
    });

    it("rejects native post-install scripts with mismatched platforms", async () => {
      await expect(
        postHandler(
          makeEvent({
            body: {
              ...validBody,
              postInstallScripts: [
                {
                  command: "exit 0",
                  platform: "Windows",
                  hostPlatform: "Linux",
                  installMode: "Native",
                  required: true,
                },
              ],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.importVersion).not.toHaveBeenCalled();
    });

    it("accepts post-install scripts", async () => {
      mocks.importVersion.mockResolvedValue("task-1");
      const postInstallScripts = [
        {
          command: "reg add HKCU\\Software\\Example /v Enabled /d 1 /f",
          platform: "Windows",
          hostPlatform: "Linux",
          installMode: "ProtonPrefix",
          required: true,
        },
      ];

      await postHandler(
        makeEvent({ body: { ...validBody, postInstallScripts } }),
      );

      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({ postInstallScripts }),
      );
    });

    it("accepts uninstall configurations", async () => {
      mocks.importVersion.mockResolvedValue("task-1");
      const uninstallConfigurations = [
        {
          command: '"uninstall.exe" /S',
          platform: "Windows",
          hostPlatform: "Linux",
          installMode: "ProtonPrefix",
        },
      ];

      await postHandler(
        makeEvent({ body: { ...validBody, uninstallConfigurations } }),
      );

      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({ uninstallConfigurations }),
      );
    });

    it("rejects native uninstallation with mismatched platforms", async () => {
      await expect(
        postHandler(
          makeEvent({
            body: {
              ...validBody,
              uninstallConfigurations: [
                {
                  command: "exit 0",
                  platform: "Windows",
                  hostPlatform: "Linux",
                  installMode: "Native",
                },
              ],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.importVersion).not.toHaveBeenCalled();
    });

    it("accepts chained setup installers", async () => {
      mocks.importVersion.mockResolvedValue("task-1");
      const setups = [
        {
          platform: "Windows",
          hostPlatform: "Linux",
          installMode: "ProtonPrefix",
          launch: "setup.exe",
        },
        {
          platform: "Windows",
          hostPlatform: "Linux",
          installMode: "ProtonPrefix",
          launch: "dlc-setup.exe",
        },
      ];

      await postHandler(makeEvent({ body: { ...validBody, setups } }));

      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({ setups }),
      );
    });

    it("accepts chained APK setup installers for Android", async () => {
      mocks.importVersion.mockResolvedValue("task-1");
      const setups = [
        {
          platform: "Android",
          hostPlatform: "Android",
          installMode: "Apk",
          launch: "base.apk",
        },
        {
          platform: "Android",
          hostPlatform: "Android",
          installMode: "Apk",
          launch: "companion.apk",
        },
      ];

      await postHandler(makeEvent({ body: { ...validBody, setups } }));

      expect(mocks.importVersion).toHaveBeenCalledWith(
        "g1",
        validBody.version,
        expect.objectContaining({ setups }),
      );
    });

    it("rejects native setup installers with mismatched platforms", async () => {
      await expect(
        postHandler(
          makeEvent({
            body: {
              ...validBody,
              setups: [
                {
                  platform: "Windows",
                  hostPlatform: "Linux",
                  installMode: "Native",
                  launch: "setup.exe",
                },
              ],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.importVersion).not.toHaveBeenCalled();
    });

    it("rejects APK setup installers for non-Android targets", async () => {
      await expect(
        postHandler(
          makeEvent({
            body: {
              ...validBody,
              setups: [
                {
                  platform: "Windows",
                  hostPlatform: "Windows",
                  installMode: "Apk",
                  launch: "setup.exe",
                },
              ],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.importVersion).not.toHaveBeenCalled();
    });

    it("rejects duplicate uninstallers for a target platform", async () => {
      await expect(
        postHandler(
          makeEvent({
            body: {
              ...validBody,
              uninstallConfigurations: [
                {
                  command: "exit 0",
                  platform: "Linux",
                  hostPlatform: "Linux",
                  installMode: "Native",
                },
                {
                  command: "exit 1",
                  platform: "Linux",
                  hostPlatform: "Linux",
                  installMode: "Native",
                },
              ],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(mocks.importVersion).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/v1/admin/import/version/preload", () => {
    it("rejects with 400 when the query is invalid", async () => {
      await expect(
        preloadHandler(makeEvent({ path: "/preload?id=g1" })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when no preload information exists", async () => {
      mocks.fetchUnimportedVersionInformation.mockResolvedValue(null);

      await expect(
        preloadHandler(
          makeEvent({ path: "/preload?id=g1&type=local&version=v1" }),
        ),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 500 when the fetch fails", async () => {
      mocks.fetchUnimportedVersionInformation.mockRejectedValue(
        new Error("disk gone"),
      );

      await expect(
        preloadHandler(
          makeEvent({ path: "/preload?id=g1&type=local&version=v1" }),
        ),
      ).rejects.toMatchObject({ statusCode: 500 });
    });

    it("returns the preload information", async () => {
      const preload = [{ platform: "Windows", filename: "game.exe" }];
      mocks.fetchUnimportedVersionInformation.mockResolvedValue(preload);

      const result = await preloadHandler(
        makeEvent({ path: "/preload?id=g1&type=local&version=v1" }),
      );

      expect(result).toEqual(preload);
      expect(mocks.fetchUnimportedVersionInformation).toHaveBeenCalledWith(
        "g1",
        { type: "local", identifier: "v1" },
      );
    });
  });
});
