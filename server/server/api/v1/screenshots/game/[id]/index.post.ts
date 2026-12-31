// create new screenshot
import prisma from "~/server/internal/db/database";
import screenshotManager from "~/server/internal/screenshots";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";

export default defineClientEventHandler(async (h3, { fetchUser }) => {
  const user = await fetchUser();
  const gameId = getRouterParam(h3, "id");
  if (!gameId)
    throw createError({
      statusCode: 400,
      statusMessage: "Missing game ID",
    });

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true },
  });
  if (!game)
    throw createError({ statusCode: 400, statusMessage: "Invalid game ID" });

  const capturedAt = getHeader(h3, "x-screenshot-captured-at");

  await screenshotManager.upload(user.id, gameId, h3.node.req, capturedAt);
});
