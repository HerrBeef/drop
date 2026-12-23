import aclManager from "~/server/internal/acls";
import libraryManager from "~/server/internal/library";
import prisma from "~/server/internal/db/database";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["game:delete"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const gameId = getRouterParam(h3, "id")!;

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { mName: true },
  });

  await libraryManager.deleteGame(gameId);

  auditHandler.logFromRequest(h3, AuditEvent.AdminGameDeleted, {
    description: `Game "${game?.mName ?? gameId}" successfully deleted.`,
    metadata: { gameId, gameName: game?.mName },
  });

  return {};
});
