import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export type UserPlaytimeGame = {
  id: string;
  name: string;
  iconObjectId: string;
  seconds: number;
};

export type UserPlaytimeStatistics = {
  totalSeconds: number;
  games: UserPlaytimeGame[];
};

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, ["playtime:read"]);
  if (!userId) throw createError({ statusCode: 403 });

  const games = await prisma.game.findMany({
    where: {
      playtime: {
        some: { userId },
      },
    },
    select: {
      id: true,
      mName: true,
      mIconObjectId: true,
      playtime: {
        where: { userId },
        select: { seconds: true },
      },
    },
  });

  const statistics = games
    .map((game) => ({
      id: game.id,
      name: game.mName,
      iconObjectId: game.mIconObjectId,
      seconds: game.playtime.reduce((total, entry) => total + entry.seconds, 0),
    }))
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));

  return {
    totalSeconds: statistics.reduce((total, game) => total + game.seconds, 0),
    games: statistics,
  } satisfies UserPlaytimeStatistics;
});
