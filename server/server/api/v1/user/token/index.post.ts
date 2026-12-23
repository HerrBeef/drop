import { type } from "arktype";
import { APITokenMode } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager, { userACLs } from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const CreateToken = type({
  name: "string",
  acls: "string[] > 0",
  expiry: "string.date.iso.parse?",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, []); // No ACLs only allows session authentication
  if (!userId) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, CreateToken);

  const invalidACLs = body.acls.filter(
    (e) => userACLs.findIndex((v) => e == v) == -1,
  );
  if (invalidACLs.length > 0)
    throw createError({
      statusCode: 400,
      statusMessage: `Invalid ACLs: ${invalidACLs.join(", ")}`,
    });

  const token = await prisma.aPIToken.create({
    data: {
      mode: APITokenMode.User,
      name: body.name,
      userId: userId,
      acls: body.acls,
      expiresAt: body.expiry ?? null,
    },
  });

  auditHandler.logFromRequest(h3, AuditEvent.AccountSettingsTokensCreate, {
    description: `API Token "${body.name}" was successfully created.`,
    metadata: { tokenId: token.id, tokenName: body.name },
  });

  return token;
});
