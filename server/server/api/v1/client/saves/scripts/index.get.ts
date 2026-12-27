import { ClientCapabilities } from "~/prisma/client/enums";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import prisma from "~/server/internal/db/database";
import saveScriptsManager from "~/server/internal/saveScripts";

export default defineClientEventHandler(async (_h3, { fetchClient }) => {
  const client = await fetchClient();
  if (!client.capabilities.includes(ClientCapabilities.CloudSaves))
    throw createError({
      statusCode: 403,
      statusMessage: "Capability not allowed.",
    });

  const scripts = await saveScriptsManager.listScripts();

  // Enrich with ratings and verification status from database
  const slugs = scripts.map((s) => s.slug);
  const [ratings, verifications] = await Promise.all([
    prisma.scriptRating.groupBy({
      by: ["scriptSlug"],
      where: { scriptSlug: { in: slugs } },
      _avg: { rating: true },
      _count: { rating: true },
    }),
    prisma.scriptVerification.findMany({
      where: { scriptSlug: { in: slugs } },
      select: { scriptSlug: true, status: true },
    }),
  ]);

  const ratingMap = new Map(
    ratings.map((r) => [
      r.scriptSlug,
      {
        averageRating: Math.round((r._avg.rating ?? 0) * 10) / 10,
        totalRatings: r._count.rating,
      },
    ]),
  );
  const verificationMap = new Map(
    verifications.map((v) => [v.scriptSlug, v.status]),
  );

  return scripts.map((script) => ({
    ...script,
    averageRating: ratingMap.get(script.slug)?.averageRating ?? 0,
    totalRatings: ratingMap.get(script.slug)?.totalRatings ?? 0,
    verificationStatus:
      verificationMap.get(script.slug) ?? ("PENDING" as const),
  }));
});
