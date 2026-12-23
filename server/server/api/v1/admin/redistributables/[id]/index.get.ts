import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No ID" });

  const redistributable = await prisma.redistributable.findUnique({
    where: { id },
    include: {
      platforms: true,
      games: {
        include: {
          game: {
            select: { id: true, mName: true, mIconObjectId: true },
          },
        },
      },
    },
  });

  if (!redistributable) {
    throw createError({
      statusCode: 404,
      statusMessage: "Redistributable not found",
    });
  }

  return redistributable;
});
