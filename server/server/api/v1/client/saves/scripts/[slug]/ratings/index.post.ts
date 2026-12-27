import { ClientCapabilities } from "~/prisma/client/enums";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";

export default defineClientEventHandler(
  async (h3, { fetchClient, fetchUser }) => {
    const client = await fetchClient();
    if (!client.capabilities.includes(ClientCapabilities.CloudSaves))
      throw createError({
        statusCode: 403,
        statusMessage: "Capability not allowed.",
      });
    const user = await fetchUser();
    const slug = getRouterParam(h3, "slug");
    if (!slug)
      throw createError({
        statusCode: 400,
        statusMessage: "No slug in route params",
      });

    const body = await readBody<{ rating: number; comment?: string }>(h3);
    const rating = body.rating;
    if (!Number.isInteger(rating) || rating < 1 || rating > 5)
      throw createError({
        statusCode: 400,
        statusMessage: "Rating must be an integer between 1 and 5",
      });

    const result = await prisma.scriptRating.upsert({
      where: {
        scriptSlug_userId: { scriptSlug: slug, userId: user.id },
      },
      create: {
        scriptSlug: slug,
        userId: user.id,
        rating,
        comment: body.comment,
      },
      update: {
        rating,
        comment: body.comment,
      },
    });

    return result;
  },
);
