import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../../utils";

const ScimMember = type({
  value: "string",
  "display?": "string",
});

const ScimGroupReplace = type({
  schemas: "string[]",
  displayName: "string",
  "members?": ScimMember.array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:write"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No id" });

  const body = await readDropValidatedBody(h3, ScimGroupReplace);

  try {
    const group = await scimManager.replaceGroup(id, {
      displayName: body.displayName,
      members: body.members,
    });

    auditHandler.logFromRequest(h3, AuditEvent.ScimGroupUpdate, {
      description: `SCIM: Group "${group.displayName}" was replaced.`,
      metadata: { scimGroupId: group.id, displayName: group.displayName },
    });

    return group;
  } catch (e) {
    handleScimError(h3, e);
  }
});
