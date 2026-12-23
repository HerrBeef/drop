import aclManager from "~/server/internal/acls";
import clientHandler from "~/server/internal/clients/handler";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["clients:revoke"]);
  if (!userId) throw createError({ statusCode: 403 });

  const clientId = getRouterParam(h3, "id");
  if (!clientId)
    throw createError({
      statusCode: 400,
      statusMessage: "Client ID missing in route params",
    });

  await clientHandler.removeClient(clientId);

  auditHandler.logFromRequest(h3, AuditEvent.AccountSettingsDevicesRevoke, {
    description: `Device "${clientId}" was successfully revoked.`,
    metadata: { clientId },
  });
});
