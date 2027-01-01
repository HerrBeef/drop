import aclManager from "~/server/internal/acls";
import { accountService } from "~/server/internal/services/account";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["audit:read"]);
  if (!userId) throw createError({ statusCode: 403 });

  const query = getQuery(h3);

  return accountService.getOwnAuditLog(userId, {
    page: Number(query.page) || 1,
    pageSize: Number(query.pageSize) || 50,
    eventName:
      typeof query.eventName === "string" && query.eventName.length > 0
        ? query.eventName
        : undefined,
  });
});
