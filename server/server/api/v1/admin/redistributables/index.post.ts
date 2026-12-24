import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import {
  mapPlatformConfig,
  validatePlatformConfig,
} from "~/server/internal/redistributables/shared";

const CreateRedistributable = type({
  name: "string > 0",
  "description?": "string",
  "notes?": "string",
  "version?": "string",
  "publisher?": "string",
  "category?": "string",
  "templateId?": "string",
  "templateVersion?": "string",
  "platforms?": type({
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

  const body = await readDropValidatedBody(h3, CreateRedistributable);
  const errors = (body.platforms ?? []).flatMap((platform, index) =>
    validatePlatformConfig(platform, `platforms[${index}]`),
  );
  if (errors.length > 0) {
    throw createError({ statusCode: 400, statusMessage: errors.join("; ") });
  }

  const redistributable = await prisma.redistributable.create({
    data: {
      name: body.name,
      description: body.description ?? "",
      notes: body.notes ?? "",
      version: body.version ?? "",
      publisher: body.publisher ?? "",
      category: body.category ?? "runtime",
      templateId: body.templateId,
      templateVersion: body.templateVersion,
      platforms: {
        create: (body.platforms ?? []).map(mapPlatformConfig),
      },
    },
    include: { platforms: true },
  });

  return redistributable;
});
