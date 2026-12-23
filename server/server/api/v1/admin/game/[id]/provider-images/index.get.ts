import { MetadataSource } from "~/prisma/client/enums";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import metadataHandler from "~/server/internal/metadata";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["game:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const gameId = getRouterParam(h3, "id");
  if (!gameId) {
    throw createError({ statusCode: 400, statusMessage: "No game ID" });
  }

  const query = getQuery(h3);
  const sourceParam = query.source?.toString();

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      mName: true,
      metadataSource: true,
      metadataId: true,
    },
  });

  if (!game) {
    throw createError({ statusCode: 404, statusMessage: "Game not found" });
  }

  // Determine which provider to use: explicit source param or game's metadata source
  const source = sourceParam
    ? (sourceParam as MetadataSource)
    : game.metadataSource;

  if (!source || source === MetadataSource.Manual) {
    throw createError({
      statusCode: 400,
      statusMessage: "No metadata source available for this game",
    });
  }

  const provider = metadataHandler.getProvider(source);
  if (!provider) {
    throw createError({
      statusCode: 400,
      statusMessage: `Provider ${source} is not enabled`,
    });
  }

  if (!provider.fetchImages) {
    return { images: [], source, gameName: game.mName };
  }

  // Use the game's metadataId if the source matches, otherwise search by name
  let providerGameId = game.metadataId;
  if (game.metadataSource !== source) {
    // Game was imported from a different source, try to find it on this provider
    const searchResults = await provider.search(game.mName);
    if (searchResults.length === 0) {
      return { images: [], source, gameName: game.mName };
    }
    providerGameId = searchResults[0].id;
  }

  const images = await provider.fetchImages({
    id: providerGameId,
    name: game.mName,
  });

  return { images, source, gameName: game.mName };
});
