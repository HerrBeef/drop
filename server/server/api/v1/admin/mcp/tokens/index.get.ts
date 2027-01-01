import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["mcp:tokens:manage"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const tokens = await prisma.aPIToken.findMany({
    where: { tokenHash: { not: null } },
    omit: { token: true, tokenHash: true },
  });

  return tokens;
});
