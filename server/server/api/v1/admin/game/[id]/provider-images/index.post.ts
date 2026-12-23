import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import { ObjectTransactionalHandler } from "~/server/internal/objects/transactional";

const ImportProviderImage = type({
  url: "string",
  type: "string",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["game:image:new"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const gameId = getRouterParam(h3, "id");
  if (!gameId) {
    throw createError({ statusCode: 400, statusMessage: "No game ID" });
  }

  const body = await readDropValidatedBody(h3, ImportProviderImage);

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true },
  });

  if (!game) {
    throw createError({ statusCode: 404, statusMessage: "Game not found" });
  }

  const transactionalHandler = new ObjectTransactionalHandler();
  const [createObject, pullObjects, dumpObjects] = transactionalHandler.new(
    {},
    ["internal:read"],
  );

  try {
    const objectId = createObject(body.url);
    await pullObjects();

    const result = (
      await prisma.game.updateManyAndReturn({
        where: { id: gameId },
        data: {
          mImageLibraryObjectIds: {
            push: objectId,
          },
        },
      })
    ).at(0);

    return result;
  } catch (e) {
    dumpObjects();
    throw createError({
      statusCode: 500,
      statusMessage: `Failed to import image: ${e}`,
    });
  }
});
