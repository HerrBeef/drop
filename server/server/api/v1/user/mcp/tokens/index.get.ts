import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, []);
  if (!userId) throw createError({ statusCode: 403 });

  const tokens = await prisma.aPIToken.findMany({
    where: { userId, tokenHash: { not: null } },
    omit: { token: true, tokenHash: true },
  });

  return tokens;
});
