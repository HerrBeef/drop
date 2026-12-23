import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["company:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readBody(h3);
  const id = getRouterParam(h3, "id")!;

  const restOfTheBody = { ...body };
  delete restOfTheBody["id"];

  const newObj = (
    await prisma.company.updateManyAndReturn({
      where: {
        id: id,
      },
      data: restOfTheBody,
      // I would put a select here, but it would be based on the body, and muck up the types
    })
  ).at(0);
  if (!newObj)
    throw createError({ statusCode: 404, message: "Company not found" });

  auditHandler.logFromRequest(h3, AuditEvent.AdminMetaEditCompany, {
    description: `Company "${newObj.mName}" was successfully edited.`,
    metadata: { companyId: id, companyName: newObj.mName },
  });

  return newObj;
});
