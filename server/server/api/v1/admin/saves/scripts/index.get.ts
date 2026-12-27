import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";
import saveScriptsManager from "~/server/internal/saveScripts";

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, []);
  if (!allowed) throw createError({ statusCode: 403 });

  const scripts = await saveScriptsManager.listScripts();
  const slugs = scripts.map((s) => s.slug);

  const [ratings, verifications, allRatings] = await Promise.all([
    prisma.scriptRating.groupBy({
      by: ["scriptSlug"],
      where: { scriptSlug: { in: slugs } },
      _avg: { rating: true },
      _count: { rating: true },
    }),
    prisma.scriptVerification.findMany({
      where: { scriptSlug: { in: slugs } },
      select: {
        scriptSlug: true,
        status: true,
        notes: true,
        updatedAt: true,
        verifier: { select: { username: true, displayName: true } },
      },
    }),
    prisma.scriptRating.findMany({
      where: { scriptSlug: { in: slugs } },
      select: {
        scriptSlug: true,
        rating: true,
        comment: true,
        createdAt: true,
        user: { select: { username: true, displayName: true } },
      },
      orderBy: { createdAt: "desc" },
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
  const verificationMap = new Map(verifications.map((v) => [v.scriptSlug, v]));
  const ratingsBySlug = new Map<string, typeof allRatings>();
  for (const r of allRatings) {
    const list = ratingsBySlug.get(r.scriptSlug) ?? [];
    list.push(r);
    ratingsBySlug.set(r.scriptSlug, list);
  }

  return scripts.map((script) => ({
    ...script,
    averageRating: ratingMap.get(script.slug)?.averageRating ?? 0,
    totalRatings: ratingMap.get(script.slug)?.totalRatings ?? 0,
    verification: verificationMap.get(script.slug) ?? {
      status: "PENDING",
      notes: null,
      updatedAt: null,
      verifier: null,
    },
    ratings: ratingsBySlug.get(script.slug) ?? [],
  }));
});
