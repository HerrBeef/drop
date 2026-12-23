import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const id = getRouterParam(h3, "id");
  if (!id) throw createError({ statusCode: 400, statusMessage: "No ID" });

  const existing = await prisma.redistributable.findUnique({
    where: { id },
  });
  if (!existing) {
    throw createError({
      statusCode: 404,
      statusMessage: "Redistributable not found",
    });
  }

  // eslint-disable-next-line drop/no-prisma-delete
  await prisma.redistributable.delete({ where: { id } });

  return { success: true };
});
