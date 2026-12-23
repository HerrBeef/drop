import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import sessionHandler from "~/server/internal/session";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["sessions:read"]);
  if (!userId) throw createError({ statusCode: 403 });

  const currentToken = await sessionHandler.getSessionToken(h3);

  const sessions = await prisma.session.findMany({
    where: {
      userId,
      expiresAt: { gt: new Date() },
    },
    orderBy: { expiresAt: "desc" },
  });

  return sessions.map((s) => {
    const data = s.data as Record<string, unknown>;
    const authenticated = data?.authenticated as
      | { userId?: string }
      | undefined;
    const oidc = data?.oidc as { iss?: string } | undefined;

    return {
      token: s.token,
      expiresAt: s.expiresAt,
      current: s.token === currentToken,
      oidcIssuer: oidc?.iss,
      userId: authenticated?.userId ?? s.userId,
    };
  });
});
