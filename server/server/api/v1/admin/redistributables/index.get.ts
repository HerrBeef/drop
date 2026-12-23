import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const redistributables = await prisma.redistributable.findMany({
    include: {
      platforms: true,
      _count: {
        select: { games: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return redistributables;
});
