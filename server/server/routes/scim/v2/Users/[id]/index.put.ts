import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../../utils";

const ScimEmail = type({
  value: "string",
  "primary?": "boolean",
});

const ScimUserReplace = type({
  schemas: "string[]",
  userName: "string",
  "externalId?": "string",
  "displayName?": "string",
  "name?": { "formatted?": "string" },
  "emails?": ScimEmail.array(),
  "active?": "boolean",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["scim:write"]);
  if (!allowed) throw createError({ statusCode: 403 });

  setScimContentType(h3);

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No id" });

  const body = await readDropValidatedBody(h3, ScimUserReplace);

  try {
    const email =
      body.emails?.find((e) => e.primary)?.value ?? body.emails?.[0]?.value;
    const user = await scimManager.replaceUser(id, {
      userName: body.userName,
      externalId: body.externalId,
      displayName: body.displayName ?? body.name?.formatted,
      email,
      active: body.active,
    });

    auditHandler.logFromRequest(h3, AuditEvent.ScimUserUpdate, {
      description: `SCIM: User "${user.userName}" was replaced.`,
      metadata: { scimUserId: user.id, userName: user.userName },
    });

    return user;
  } catch (e) {
    handleScimError(h3, e);
  }
});
