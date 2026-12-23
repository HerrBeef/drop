import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

const SetGameRedistributables = type({
  "redistributables?": type({
    redistributableId: "string",
    "required?": "boolean",
  }).array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["game:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const gameId = getRouterParam(h3, "id");
  if (!gameId)
    throw createError({ statusCode: 400, statusMessage: "No game ID" });

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true },
  });
  if (!game) {
    throw createError({ statusCode: 404, statusMessage: "Game not found" });
  }

  const body = await readDropValidatedBody(h3, SetGameRedistributables);
  const redistributables = body.redistributables ?? [];

  // Verify all redistributables exist
  const ids = redistributables.map((r) => r.redistributableId);
  if (ids.length > 0) {
    const count = await prisma.redistributable.count({
      where: { id: { in: ids } },
    });
    if (count !== ids.length) {
      throw createError({
        statusCode: 400,
        statusMessage: "One or more redistributables not found",
      });
    }
  }

  // Delete existing links not in the new set
  await prisma.gameRedistributable.deleteMany({
    where: {
      gameId,
      redistributableId: { notIn: ids },
    },
  });

  // Upsert links
  for (const r of redistributables) {
    await prisma.gameRedistributable.upsert({
      where: {
        gameId_redistributableId: {
          gameId,
          redistributableId: r.redistributableId,
        },
      },
      create: {
        gameId,
        redistributableId: r.redistributableId,
        required: r.required ?? true,
      },
      update: {
        required: r.required ?? true,
      },
    });
  }

  const links = await prisma.gameRedistributable.findMany({
    where: { gameId },
    include: {
      redistributable: {
        include: { platforms: true },
      },
    },
  });

  return links.map((link) => ({
    ...link.redistributable,
    required: link.required,
  }));
});
