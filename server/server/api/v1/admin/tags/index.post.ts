import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const CreateTag = type({
  name: "string",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["tags:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, CreateTag);

  const tag = await prisma.gameTag.create({
    data: {
      ...body,
    },
  });

  auditHandler.logFromRequest(h3, AuditEvent.AdminMetaAddTag, {
    description: `Tag "${body.name}" was successfully added.`,
    metadata: { tagId: tag.id, tagName: body.name },
  });

  return tag;
});
