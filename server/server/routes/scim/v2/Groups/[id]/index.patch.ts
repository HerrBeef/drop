import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../../utils";

const ScimPatchOp = type({
  op: "'add' | 'remove' | 'replace'",
  "path?": "string",
  "value?": "unknown",
});

const ScimPatchRequest = type({
  schemas: "string[]",
  Operations: ScimPatchOp.array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:write"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No id" });

  const body = await readDropValidatedBody(h3, ScimPatchRequest);

  try {
    const group = await scimManager.patchGroup(id, body.Operations);

    auditHandler.logFromRequest(h3, AuditEvent.ScimGroupUpdate, {
      description: `SCIM: Group "${group.displayName}" was patched.`,
      metadata: {
        scimGroupId: group.id,
        displayName: group.displayName,
        operations: body.Operations.length,
      },
    });

    return group;
  } catch (e) {
    handleScimError(h3, e);
  }
});
