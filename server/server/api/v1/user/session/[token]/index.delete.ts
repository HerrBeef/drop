import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import sessionHandler from "~/server/internal/session";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["sessions:revoke"]);
  if (!userId) throw createError({ statusCode: 403 });

  const token = getRouterParam(h3, "token");
  if (!token)
    throw createError({
      statusCode: 400,
      statusMessage: "Session token missing in route params",
    });

  const session = await prisma.session.findUnique({
    where: { token },
  });
  if (!session || session.userId !== userId)
    throw createError({ statusCode: 404 });

  await sessionHandler.signoutByToken(token);
});
