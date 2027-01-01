import aclManager from "~/server/internal/acls";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, []);
  if (!userId) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "Missing id" });

  const result = await prisma.aPIToken.deleteMany({
    where: { id, userId, tokenHash: { not: null } },
  });
  if (result.count === 0) {
    throw createError({
      statusCode: 404,
      statusMessage: "MCP token not found",
    });
  }

  auditHandler.logFromRequest(h3, AuditEvent.McpTokenRevoke, {
    description: `MCP token ${id} revoked.`,
    metadata: { tokenId: id },
  });

  return { success: true };
});
