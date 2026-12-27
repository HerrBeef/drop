import { type } from "arktype";
import type { VerificationStatus } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import prisma from "~/server/internal/db/database";

const VerifyScript = type({
  status: "'PENDING' | 'VERIFIED' | 'REJECTED' | 'NEEDS_WORK'",
  "notes?": "string",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, []);
  if (!allowed) throw createError({ statusCode: 403 });

  const slug = getRouterParam(h3, "slug");
  if (!slug)
    throw createError({
      statusCode: 400,
      statusMessage: "No slug in route params",
    });

  const body = await readDropValidatedBody(h3, VerifyScript);
  const userId = await aclManager.getUserIdACL(h3, []);

  const verification = await prisma.scriptVerification.upsert({
    where: { scriptSlug: slug },
    create: {
      scriptSlug: slug,
      status: body.status as VerificationStatus,
      notes: body.notes,
      verifiedBy: userId,
    },
    update: {
      status: body.status as VerificationStatus,
      notes: body.notes,
      verifiedBy: userId,
    },
  });

  auditHandler.logFromRequest(h3, AuditEvent.AdminScriptVerify, {
    description: `Script "${slug}" verification set to ${body.status}.`,
  });

  return verification;
});
