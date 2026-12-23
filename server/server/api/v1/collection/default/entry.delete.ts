import aclManager from "~/server/internal/acls";
import userLibraryManager from "~/server/internal/userlibrary";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["library:remove"]);
  if (!userId)
    throw createError({
      statusCode: 403,
      statusMessage: "Requires authentication",
    });

  const body = await readBody(h3);

  const gameId = body.id;
  if (!gameId)
    throw createError({ statusCode: 400, statusMessage: "Game ID required" });

  await userLibraryManager.libraryRemove(gameId, userId);

  auditHandler.logFromRequest(h3, AuditEvent.StoreRemoveGame, {
    description: `Game successfully removed from library.`,
    metadata: { gameId },
  });

  return {};
});
