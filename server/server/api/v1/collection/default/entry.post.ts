import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import userLibraryManager from "~/server/internal/userlibrary";
import { getGameAccessFilter } from "~/server/internal/utils/ageRestrictions";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const user = await aclManager.getUserACL(h3, ["library:add"]);
  if (!user)
    throw createError({
      statusCode: 403,
      statusMessage: "Requires authentication",
    });

  const body = await readBody(h3);
  const gameId = body.id;
  if (!gameId)
    throw createError({ statusCode: 400, statusMessage: "Game ID required" });

  const accessFilter = await getGameAccessFilter(user.id, user.admin);
  if (accessFilter) {
    const allowed = await prisma.game.count({
      where: { id: gameId, ...accessFilter },
    });
    if (allowed === 0)
      throw createError({ statusCode: 404, statusMessage: "Game not found" });
  }

  // Add the game to the default collection
  await userLibraryManager.libraryAdd(gameId, user.id);

  auditHandler.logFromRequest(h3, AuditEvent.StoreAddGame, {
    description: `Game successfully added to library.`,
    metadata: { gameId },
  });

  return {};
});
