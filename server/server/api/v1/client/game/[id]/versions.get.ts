import { ArkErrors, type } from "arktype";
import type { Platform } from "~/prisma/client/enums";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";
import type { GameVersionSize } from "~/server/internal/gamesize";
import gameSizeManager from "~/server/internal/gamesize";

type VersionDownloadOptionRedistributablePlatform = {
  platform: Platform;
  hostPlatform: Platform;
  sourceType: string;
  downloadUrl: string | null;
  objectId: string | null;
  sha256: string | null;
  size: string | null;
  installCommand: string;
  installMode: string;
  packageFormat: string | null;
  detectionType: string;
  detectionValue: string;
};

type VersionDownloadOptionUninstallConfiguration = {
  uninstallId: string;
  command: string;
  platform: Platform;
  hostPlatform: Platform;
  installMode: string;
  versionId: string;
};

type VersionDownloadOption = {
  gameId: string;
  versionId: string;
  displayName?: string | undefined;
  versionPath?: string | undefined;
  platform: Platform;
  size: GameVersionSize;
  requiredContent: Array<{
    gameId: string;
    versionId: string;
    name: string;
    iconObjectId: string;
    shortDescription: string;
    size: GameVersionSize;
  }>;
  uninstallConfigurations: Array<VersionDownloadOptionUninstallConfiguration>;
  requiredRedistributables: Array<{
    id: string;
    name: string;
    version: string;
    publisher: string;
    description: string;
    required: boolean;
    platform: VersionDownloadOptionRedistributablePlatform | null;
    platforms: Array<VersionDownloadOptionRedistributablePlatform>;
  }>;
};

const Query = type({
  previous: "string?",
});

export default defineClientEventHandler(async (h3) => {
  const id = getRouterParam(h3, "id")!;
  if (!id)
    throw createError({
      statusCode: 400,
      statusMessage: "No ID in router params",
    });

  const query = Query(getQuery(h3));
  if (query instanceof ArkErrors)
    throw createError({ statusCode: 400, message: query.summary });

  // Fetch game-level redistributables (shared across all versions)
  const gameRedistributables = await prisma.gameRedistributable.findMany({
    where: { gameId: id },
    include: {
      redistributable: {
        include: { platforms: true },
      },
    },
  });

  const rawVersions = await prisma.gameVersion.findMany({
    where: {
      gameId: id,
    },
    orderBy: {
      versionIndex: "desc", // Latest one first
    },
    select: {
      versionId: true,
      displayName: true,
      versionPath: true,
      gameId: true,
      launches: {
        select: {
          platform: true,
          emulator: {
            select: {
              gameVersion: {
                select: {
                  game: {
                    select: {
                      mName: true,
                      mShortDescription: true,
                      mIconObjectId: true,
                      id: true,
                    },
                  },
                  versionId: true,
                },
              },
            },
          },
        },
      },
      setups: { orderBy: { position: "asc" } },
      postInstallScripts: { select: { platform: true } },
      uninstallConfigurations: true,
    },
  });

  const versions: Array<VersionDownloadOption> = (
    await Promise.all(
      rawVersions.map(async (v) => {
        const platformOptions: Map<
          Platform,
          VersionDownloadOption["requiredContent"]
        > = new Map();

        for (const launch of [
          ...v.launches,
          ...v.setups,
          ...v.postInstallScripts,
        ]) {
          if (!platformOptions.has(launch.platform))
            platformOptions.set(launch.platform, []);
        }

        for (const launch of v.launches) {
          if (launch.emulator) {
            const old = platformOptions.get(launch.platform)!;
            const gv = launch.emulator.gameVersion;
            old.push({
              gameId: gv.game.id,
              versionId: gv.versionId,
              name: gv.game.mName,
              iconObjectId: gv.game.mIconObjectId,
              shortDescription: gv.game.mShortDescription,
              size: (await gameSizeManager.getVersionSize(gv.versionId))!,
            });
          }
        }

        const size = await gameSizeManager.getVersionSize(
          v.versionId,
          query.previous,
        );

        return platformOptions
          .entries()
          .map(([platform, requiredContent]) => {
            const requiredRedistributables = gameRedistributables
              .map((link) => {
                const platforms = link.redistributable.platforms
                  .filter((p) => p.platform === platform)
                  .map((platformConfig) => ({
                    platform: platformConfig.platform,
                    hostPlatform: platformConfig.hostPlatform,
                    sourceType: platformConfig.sourceType,
                    downloadUrl: platformConfig.downloadUrl,
                    objectId: platformConfig.objectId,
                    sha256: platformConfig.sha256,
                    size: platformConfig.size?.toString() ?? null,
                    installCommand: platformConfig.installCommand,
                    installMode: platformConfig.installMode,
                    packageFormat: platformConfig.packageFormat,
                    detectionType: platformConfig.detectionType,
                    detectionValue: platformConfig.detectionValue,
                  }));
                return {
                  id: link.redistributable.id,
                  name: link.redistributable.name,
                  version: link.redistributable.version,
                  publisher: link.redistributable.publisher,
                  description: link.redistributable.description,
                  required: link.required,
                  platform: platforms[0] ?? null,
                  platforms,
                };
              })
              .filter((r) => r.platforms.length > 0);

            return {
              gameId: v.gameId,
              versionId: v.versionId,
              displayName: v.displayName || undefined,
              versionPath: v.versionPath || undefined,
              platform,
              requiredContent,
              requiredRedistributables,
              uninstallConfigurations: (v.uninstallConfigurations ?? []).filter(
                (configuration) => configuration.platform === platform,
              ),
              size: size!,
            } satisfies VersionDownloadOption;
          })
          .toArray();
      }),
    )
  ).flat();

  return versions;
});
