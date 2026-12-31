import { AuthMec } from "~/prisma/client/enums";
import { type } from "arktype";
import prisma from "~/server/internal/db/database";
import sessionHandler, {
  PASSWORD_RESET_SESSION_KEY,
} from "~/server/internal/session";
import { createHashArgon2 } from "~/server/internal/auth";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const resetValidator = type({
  password: "string >= 8",
  "rememberMe?": "boolean | undefined",
});

export default defineEventHandler<{
  body: typeof resetValidator.infer;
}>(async (h3) => {
  const body = resetValidator(await readBody(h3));
  if (body instanceof type.errors) {
    throw createError({
      statusCode: 400,
      message: body.summary,
    });
  }

  const session = await sessionHandler.getSession(h3);
  const userId = session?.data[PASSWORD_RESET_SESSION_KEY];
  if (typeof userId !== "string") {
    throw createError({ statusCode: 403 });
  }

  const authMek = await prisma.linkedAuthMec.findFirst({
    where: {
      userId,
      mec: AuthMec.Simple,
      version: 1,
    },
    select: {
      user: {
        select: { enabled: true },
      },
    },
  });
  if (!authMek?.user.enabled) {
    throw createError({ statusCode: 403 });
  }

  const credentials = await createHashArgon2(body.password);
  const updated = await prisma.linkedAuthMec.updateMany({
    where: {
      userId,
      mec: AuthMec.Simple,
      version: 1,
    },
    data: {
      version: 2,
      credentials,
    },
  });
  if (updated.count !== 1) {
    throw createError({ statusCode: 403 });
  }

  await sessionHandler.deleteSessionDataKey(h3, PASSWORD_RESET_SESSION_KEY);
  const result = await sessionHandler.signin(h3, userId, {
    rememberMe: body.rememberMe ?? false,
  });
  if (result === "fail") {
    throw createError({ statusCode: 500, message: "Failed to create session" });
  }

  auditHandler.logFromRequest(h3, AuditEvent.AuthSignin, {
    description: `User "${userId}" reset a legacy password and signed-in.`,
    success: true,
    userId,
    metadata: { userId, reason: "legacy_password_reset" },
  });

  return { userId, result };
});
