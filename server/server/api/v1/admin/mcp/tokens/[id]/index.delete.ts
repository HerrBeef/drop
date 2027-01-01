import aclManager from "~/server/internal/acls";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { revokeMcpToken } from "~/server/internal/mcp/token";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["mcp:tokens:manage"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "Missing id" });

  const revoked = await revokeMcpToken(id);
  if (!revoked) {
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
