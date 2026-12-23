import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../utils";

const ScimMember = type({
  value: "string",
  "display?": "string",
});

const ScimGroupCreate = type({
  schemas: "string[]",
  displayName: "string",
  "members?": ScimMember.array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:write"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const body = await readDropValidatedBody(h3, ScimGroupCreate);

  try {
    const group = await scimManager.createGroup({
      displayName: body.displayName,
      members: body.members,
    });

    auditHandler.logFromRequest(h3, AuditEvent.ScimGroupCreate, {
      description: `SCIM: Group "${group.displayName}" was created.`,
      metadata: { scimGroupId: group.id, displayName: group.displayName },
    });

    setHeader(h3, "Location", group.meta.location ?? "");
    h3.node.res.statusCode = 201;
    return group;
  } catch (e) {
    handleScimError(h3, e);
  }
});
