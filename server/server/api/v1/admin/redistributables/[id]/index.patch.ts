import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import {
  mapPlatformConfig,
  validatePlatformConfig,
} from "~/server/internal/redistributables/shared";

const UpdateRedistributable = type({
  "name?": "string > 0",
  "description?": "string",
  "notes?": "string",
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
    "installCommand?": "string",
    "installMode?": "'native' | 'proton-prefix'",
    "packageFormat?": "'tar' | 'deb' | 'rpm' | 'appimage'",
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
  const errors = (body.platforms ?? []).flatMap((platform, index) =>
    validatePlatformConfig(platform, `platforms[${index}]`),
  );
  if (errors.length > 0) {
    throw createError({ statusCode: 400, statusMessage: errors.join("; ") });
  }

  // Update scalar fields
  // SAFETY: existence verified above via findUnique
  // eslint-disable-next-line drop/no-prisma-delete
  await prisma.redistributable.update({
    where: { id },
    data: {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.notes !== undefined && { notes: body.notes }),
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
    const platformData = mapPlatformConfig(p);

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
