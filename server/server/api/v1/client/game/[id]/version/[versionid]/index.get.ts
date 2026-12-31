import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";

export default defineClientEventHandler(async (h3) => {
  const id = getRouterParam(h3, "id");
  const version = getRouterParam(h3, "versionid");
  if (!id || !version)
    throw createError({
      statusCode: 400,
      statusMessage: "Missing id or version in route params",
    });

  const gameVersion = await prisma.gameVersion.findUnique({
    where: {
      versionId: version,
    },
    include: {
      launches: {
        include: {
          emulator: {
            include: {
              gameVersion: {
                select: {
                  game: {
                    select: {
                      id: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      setups: { orderBy: { position: "asc" } },
      postInstallScripts: { orderBy: { position: "asc" } },
      uninstallConfigurations: true,
    },
  });

  if (!gameVersion)
    throw createError({
      statusCode: 404,
      statusMessage: "Game version not found",
    });

  // Fetch game-level redistributables with platform configs
  const gameRedistributables = await prisma.gameRedistributable.findMany({
    where: { gameId: id },
    include: {
      redistributable: {
        include: { platforms: true },
      },
    },
  });

  const redistributables = gameRedistributables.map((link) => ({
    id: link.redistributable.id,
    name: link.redistributable.name,
    version: link.redistributable.version,
    publisher: link.redistributable.publisher,
    description: link.redistributable.description,
    required: link.required,
    platforms: link.redistributable.platforms.map((p) => ({
      platform: p.platform,
      hostPlatform: p.hostPlatform,
      sourceType: p.sourceType,
      downloadUrl: p.downloadUrl,
      objectId: p.objectId,
      sha256: p.sha256,
      size: p.size?.toString() ?? null,
      installCommand: p.installCommand,
      installMode: p.installMode,
      packageFormat: p.packageFormat,
      detectionType: p.detectionType,
      detectionValue: p.detectionValue,
    })),
  }));

  const gameVersionMapped = {
    ...gameVersion,
    launches: gameVersion.launches.map((launch) => ({
      ...launch,
      emulator: launch.emulator
        ? {
            ...launch.emulator,
            gameVersion: undefined,
            gameId: launch.emulator.gameVersion.game.id,
          }
        : undefined,
    })),
    redistributables,
    uninstallConfigurations: gameVersion.uninstallConfigurations ?? [],
  };

  return gameVersionMapped;
});
