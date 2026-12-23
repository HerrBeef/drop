import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

const UpdateRedistributable = type({
  "name?": "string > 0",
  "description?": "string",
  "version?": "string",
  "publisher?": "string",
  "category?": "string",
  "platforms?": type({
    "id?": "string",
    platform: "'windows' | 'linux' | 'macos'",
    "hostPlatform?": "'windows' | 'linux' | 'macos'",
    sourceType: "'server' | 'url' | 'manual'",
    "objectId?": "string",
    "downloadUrl?": "string",
    "sha256?": "string",
    "size?": "number",
    installCommand: "string > 0",
    "installMode?": "'native' | 'proton-prefix'",
    "detectionType?": "'file' | 'registry' | 'command' | 'proton-file'",
    detectionValue: "string > 0",
  }).array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No ID" });

  const existing = await prisma.redistributable.findUnique({
    where: { id },
    include: { platforms: true },
  });
  if (!existing) {
    throw createError({
      statusCode: 404,
      statusMessage: "Redistributable not found",
    });
  }

  const body = await readDropValidatedBody(h3, UpdateRedistributable);

  // Update scalar fields
  // SAFETY: existence verified above via findUnique
  // eslint-disable-next-line drop/no-prisma-delete
  await prisma.redistributable.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.version !== undefined && { version: body.version }),
      ...(body.publisher !== undefined && { publisher: body.publisher }),
      ...(body.category !== undefined && { category: body.category }),
    },
  });

  // Update platforms: delete removed, update existing, create new
  const platforms = body.platforms ?? [];
  const bodyPlatformIds = platforms.filter((p) => p.id).map((p) => p.id!);
  const existingPlatformIds = existing.platforms.map((p) => p.id);

  // Delete platforms not in the update
  const toDelete = existingPlatformIds.filter(
    (pid) => !bodyPlatformIds.includes(pid),
  );
  for (const pid of toDelete) {
    // eslint-disable-next-line drop/no-prisma-delete
    await prisma.redistributablePlatform.delete({ where: { id: pid } });
  }

  // Upsert platforms
  for (const p of platforms) {
    const platformData = {
      platform:
        p.platform === "windows"
          ? "Windows"
          : p.platform === "linux"
            ? "Linux"
            : "macOS",
      hostPlatform:
        (p.hostPlatform ?? p.platform) === "windows"
          ? "Windows"
          : (p.hostPlatform ?? p.platform) === "linux"
            ? "Linux"
            : "macOS",
      sourceType:
        p.sourceType === "server"
          ? "Server"
          : p.sourceType === "url"
            ? "Url"
            : "Manual",
      objectId: p.objectId,
      downloadUrl: p.downloadUrl,
      sha256: p.sha256,
      size: p.size,
      installCommand: p.installCommand,
      installMode:
        p.installMode === "proton-prefix" ? "ProtonPrefix" : "Native",
      detectionType:
        p.detectionType === "registry"
          ? "Registry"
          : p.detectionType === "command"
            ? "Command"
            : p.detectionType === "proton-file"
              ? "ProtonFile"
              : "File",
      detectionValue: p.detectionValue,
    } as const;

    if (p.id && existingPlatformIds.includes(p.id)) {
      // eslint-disable-next-line drop/no-prisma-delete
      await prisma.redistributablePlatform.update({
        where: { id: p.id },
        data: platformData,
      });
    } else {
      await prisma.redistributablePlatform.create({
        data: {
          ...platformData,
          redistributableId: id,
        },
      });
    }
  }

  return prisma.redistributable.findUnique({
    where: { id },
    include: { platforms: true },
  });
});
