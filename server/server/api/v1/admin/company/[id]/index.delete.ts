import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["company:delete"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id")!;

  const existing = await prisma.company.findUnique({
    where: { id },
    select: { mName: true },
  });

  const company = await prisma.company.deleteMany({ where: { id } });
  if (company.count == 0)
    throw createError({ statusCode: 404, statusMessage: "Company not found" });

  auditHandler.logFromRequest(h3, AuditEvent.AdminMetaDeleteCompany, {
    description: `Company "${existing?.mName ?? id}" was successfully deleted.`,
    metadata: { companyId: id, companyName: existing?.mName },
  });

  return;
});
