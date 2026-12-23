import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../../utils";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:write"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No id" });

  try {
    const user = await scimManager.getUser(id);
    await scimManager.deleteUser(id);

    auditHandler.logFromRequest(h3, AuditEvent.ScimUserDelete, {
      description: `SCIM: User "${user?.userName ?? id}" was deleted.`,
      metadata: { scimUserId: id, userName: user?.userName },
    });

    h3.node.res.statusCode = 204;
    return null;
  } catch (e) {
    handleScimError(h3, e);
  }
});
