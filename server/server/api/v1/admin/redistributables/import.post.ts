import { readDropValidatedBody } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import {
  communityTemplateImportSchema,
  mapCommunityTemplate,
  validateTemplateImport,
} from "~/server/internal/redistributables/template";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, communityTemplateImportSchema);
  const errors = validateTemplateImport(body.template, body.sourceUrl);
  if (errors.length > 0) {
    throw createError({ statusCode: 400, statusMessage: errors.join("; ") });
  }

  const existing = await prisma.redistributable.findUnique({
    where: { templateId: body.template.id },
  });
  if (existing) {
    throw createError({
      statusCode: 409,
      statusMessage:
        "Template is already imported; synchronize the existing entry instead",
    });
  }

  const { platforms, ...data } = mapCommunityTemplate(
    body.template,
    body.sourceUrl,
  );
  return prisma.redistributable.create({
    data: {
      ...data,
      platforms: { create: platforms },
    },
    include: { platforms: true },
  });
});
