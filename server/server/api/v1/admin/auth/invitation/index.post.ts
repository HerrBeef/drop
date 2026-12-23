import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import { SharedRegisterValidator } from "../../../auth/signup/simple.post";
import { systemConfig } from "~/server/internal/config/sys-conf";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const CreateInvite = SharedRegisterValidator.partial()
  .and({
    expires: "string",
    isAdmin: "boolean = false",
  })
  .configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, [
    "auth:simple:invitation:new",
    "setup",
  ]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, CreateInvite);

  const invitation = await prisma.invitation.create({
    data: body,
  });

  auditHandler.logFromRequest(h3, AuditEvent.AdminUsersSendInvitation, {
    description: `Invitation to "${body.email ?? body.username ?? invitation.id}" was successfully sent.`,
    metadata: {
      invitationId: invitation.id,
      email: body.email,
      username: body.username,
    },
  });

  return {
    ...invitation,
    inviteUrl: `${systemConfig.getExternalUrl()}/auth/register?id=${invitation.id}`,
  };
});
