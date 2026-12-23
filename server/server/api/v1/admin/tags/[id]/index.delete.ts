import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["tags:delete"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id")!;

  const existing = await prisma.gameTag.findUnique({
    where: { id },
    select: { name: true },
  });

  const tag = await prisma.gameTag.deleteMany({ where: { id } });
  if (tag.count == 0)
    throw createError({ statusCode: 404, statusMessage: "Tag not found" });

  auditHandler.logFromRequest(h3, AuditEvent.AdminMetaDeleteTag, {
    description: `Tag "${existing?.name ?? id}" was successfully deleted.`,
    metadata: { tagId: id, tagName: existing?.name },
  });

  return;
});
