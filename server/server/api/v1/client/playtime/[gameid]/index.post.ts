import { type } from "arktype";
import { ClientCapabilities } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";

const maxElapsedSeconds = 31536000;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PlaytimeBody = type({
  "id?": "string",
  "clientId?": "string",
  seconds: "number.integer",
}).configure(throwingArktype);

export default defineClientEventHandler(
  async (h3, { fetchClient, fetchUser }) => {
    const client = await fetchClient();
    if (!client.capabilities.includes(ClientCapabilities.TrackPlaytime))
      throw createError({
        statusCode: 403,
        statusMessage: "Capability not allowed.",
      });
    const user = await fetchUser();
    const gameId = getRouterParam(h3, "gameid");
    if (!gameId)
      throw createError({
        statusCode: 400,
        statusMessage: "No gameID in route params",
      });

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { id: true },
    });
    if (!game)
      throw createError({ statusCode: 400, statusMessage: "Invalid game ID" });

    const body = await readDropValidatedBody(h3, PlaytimeBody);
    const elapsedSeconds = body.seconds;
    if (elapsedSeconds <= 0 || elapsedSeconds > maxElapsedSeconds)
      throw createError({
        statusCode: 400,
        statusMessage: `seconds must be between 1 and ${maxElapsedSeconds}.`,
      });

    const sessionId = body.id;
    const clientId = body.clientId;
    if (sessionId && !uuidPattern.test(sessionId))
      throw createError({
        statusCode: 400,
        statusMessage: "Invalid session ID",
      });
    if (Boolean(sessionId) !== Boolean(clientId))
      throw createError({
        statusCode: 400,
        statusMessage: "Session ID and client ID must be provided together",
      });

    if (sessionId && clientId) {
      if (clientId !== client.id)
        throw createError({
          statusCode: 409,
          statusMessage: "Playtime session belongs to a different client",
        });

      return prisma.$transaction(async (transaction) => {
        const inserted = await transaction.playtimeSession.createMany({
          data: {
            id: sessionId,
            gameId,
            userId: user.id,
            clientId,
            seconds: elapsedSeconds,
          },
          skipDuplicates: true,
        });

        if (inserted.count === 1) {
          return transaction.playtime.upsert({
            where: {
              gameId_userId: {
                gameId,
                userId: user.id,
              },
            },
            create: {
              gameId,
              userId: user.id,
              seconds: elapsedSeconds,
            },
            update: {
              seconds: { increment: elapsedSeconds },
            },
          });
        }

        const existing = await transaction.playtimeSession.findUnique({
          where: { id: sessionId },
        });
        if (
          !existing ||
          existing.gameId !== gameId ||
          existing.userId !== user.id ||
          existing.clientId !== client.id ||
          existing.seconds !== elapsedSeconds
        )
          throw createError({
            statusCode: 409,
            statusMessage:
              "Playtime session already exists with different data",
          });

        return transaction.playtime.findUniqueOrThrow({
          where: {
            gameId_userId: {
              gameId,
              userId: user.id,
            },
          },
        });
      });
    }

    return prisma.playtime.upsert({
      where: {
        gameId_userId: {
          gameId,
          userId: user.id,
        },
      },
      create: {
        gameId,
        userId: user.id,
        seconds: elapsedSeconds,
      },
      update: {
        seconds: { increment: elapsedSeconds },
      },
    });
  },
);
