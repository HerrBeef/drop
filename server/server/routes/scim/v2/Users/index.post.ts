import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import scimManager from "~/server/internal/scim";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { handleScimError, setScimContentType } from "../../utils";

const ScimEmail = type({
  value: "string",
  "primary?": "boolean",
});

const ScimUserCreate = type({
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

  const body = await readDropValidatedBody(h3, ScimUserCreate);

  try {
    const email =
      body.emails?.find((e) => e.primary)?.value ?? body.emails?.[0]?.value;
    const user = await scimManager.createUser({
      userName: body.userName,
      externalId: body.externalId,
      displayName: body.displayName ?? body.name?.formatted,
      email,
      active: body.active,
    });

    auditHandler.logFromRequest(h3, AuditEvent.ScimUserCreate, {
      description: `SCIM: User "${user.userName}" was created.`,
      metadata: { scimUserId: user.id, userName: user.userName },
    });

    setHeader(h3, "Location", user.meta.location ?? "");
    h3.node.res.statusCode = 201;
    return user;
  } catch (e) {
    handleScimError(h3, e);
  }
});
