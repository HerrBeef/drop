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
    const user = await scimManager.patchUser(id, body.Operations);

    auditHandler.logFromRequest(h3, AuditEvent.ScimUserUpdate, {
      description: `SCIM: User "${user.userName}" was patched.`,
      metadata: {
        scimUserId: user.id,
        userName: user.userName,
        operations: body.Operations.length,
      },
    });

    return user;
  } catch (e) {
    handleScimError(h3, e);
  }
});
