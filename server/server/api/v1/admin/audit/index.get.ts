import aclManager from "~/server/internal/acls";
import { auditService } from "~/server/internal/services/audit";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["audit:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const query = getQuery(h3);

  return auditService.search({
    page: Number(query.page) || 1,
    pageSize: Number(query.pageSize) || 50,
    eventName:
      typeof query.eventName === "string" && query.eventName.length > 0
        ? query.eventName
        : undefined,
    userId:
      typeof query.userId === "string" && query.userId.length > 0
        ? query.userId
        : undefined,
    success:
      query.success === "true"
        ? true
        : query.success === "false"
          ? false
          : undefined,
    includeUser: true,
  });
});
