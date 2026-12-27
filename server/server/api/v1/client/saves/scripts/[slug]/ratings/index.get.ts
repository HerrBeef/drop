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

    const ratings = await prisma.scriptRating.findMany({
      where: { scriptSlug: slug },
      select: {
        rating: true,
        comment: true,
        createdAt: true,
        user: { select: { username: true, displayName: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const verification = await prisma.scriptVerification.findUnique({
      where: { scriptSlug: slug },
      select: { status: true, notes: true, updatedAt: true },
    });

    const average =
      ratings.length > 0
        ? ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length
        : 0;

    return {
      slug,
      ratings,
      averageRating: Math.round(average * 10) / 10,
      totalRatings: ratings.length,
      verification: verification ?? { status: "PENDING", notes: null },
      userRating: ratings.find((r) => r.user.username === user.username)
        ?.rating,
    };
  },
);
