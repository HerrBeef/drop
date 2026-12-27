import { ArkErrors, type } from "arktype";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";

const Query = type({
  "versionCode?": "number",
  "packageName?": "string",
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

  const currentVersionCode = query.versionCode ?? 0;

  // Find the latest version for this game with a versionCode set (Android)
  const latestVersion = await prisma.gameVersion.findFirst({
    where: {
      gameId: id,
      versionCode: { not: null },
    },
    orderBy: { versionCode: "desc" },
    select: {
      versionId: true,
      versionCode: true,
      displayName: true,
      versionPath: true,
      minSdk: true,
      targetSdk: true,
      changelog: true,
      androidAbis: true,
      created: true,
    },
  });

  if (!latestVersion || latestVersion.versionCode === null) {
    return {
      updateAvailable: false,
      currentVersionCode,
      latestVersionCode: null,
      message: "No versions with versionCode found for this game",
    };
  }

  const updateAvailable = latestVersion.versionCode > currentVersionCode;

  if (!updateAvailable) {
    return {
      updateAvailable: false,
      currentVersionCode,
      latestVersionCode: latestVersion.versionCode,
    };
  }

  // Get download size for the latest version
  const latestVersionFull = await prisma.gameVersion.findUnique({
    where: { versionId: latestVersion.versionId },
    select: {
      dropletManifest: true,
    },
  });

  return {
    updateAvailable: true,
    currentVersionCode,
    latestVersionCode: latestVersion.versionCode,
    versionId: latestVersion.versionId,
    displayName: latestVersion.displayName,
    versionPath: latestVersion.versionPath,
    minSdk: latestVersion.minSdk,
    targetSdk: latestVersion.targetSdk,
    changelog: latestVersion.changelog,
    androidAbis: latestVersion.androidAbis,
    releaseDate: latestVersion.created,
  };
});
