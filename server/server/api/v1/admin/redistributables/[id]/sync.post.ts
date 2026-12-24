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

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No ID" });

  const body = await readDropValidatedBody(h3, communityTemplateImportSchema);
  const errors = validateTemplateImport(body.template, body.sourceUrl);
  if (errors.length > 0) {
    throw createError({ statusCode: 400, statusMessage: errors.join("; ") });
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.redistributable.findUnique({ where: { id } });
    if (!existing) {
      throw createError({
        statusCode: 404,
        statusMessage: "Redistributable not found",
      });
    }
    if (existing.templateId !== body.template.id) {
      throw createError({
        statusCode: 409,
        statusMessage:
          "Template ID does not match the selected redistributable",
      });
    }

    await tx.redistributablePlatform.deleteMany({
      where: { redistributableId: id },
    });

    const { platforms, ...data } = mapCommunityTemplate(
      body.template,
      body.sourceUrl,
    );
    return tx.redistributable.update({
      where: { id },
      data: {
        ...data,
        platforms: { create: platforms },
      },
      include: { platforms: true },
    });
  });
});
