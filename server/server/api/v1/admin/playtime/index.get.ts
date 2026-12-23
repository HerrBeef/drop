import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

export type AdminPlaytimePlayer = {
  id: string;
  username: string;
  displayName: string;
  seconds: number;
};

export type AdminPlaytimeGame = {
  id: string;
  name: string;
  iconObjectId: string;
  totalSeconds: number;
  players: AdminPlaytimePlayer[];
};

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["playtime:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const games = await prisma.game.findMany({
    select: {
      id: true,
      mName: true,
      mIconObjectId: true,
      playtime: {
        select: {
          seconds: true,
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
            },
          },
        },
      },
    },
  });

  return games
    .map((game) => {
      const players = game.playtime
        .map((entry) => ({
          id: entry.user.id,
          username: entry.user.username,
          displayName: entry.user.displayName,
          seconds: entry.seconds,
        }))
        .sort(
          (a, b) =>
            b.seconds - a.seconds || a.displayName.localeCompare(b.displayName),
        );

      return {
        id: game.id,
        name: game.mName,
        iconObjectId: game.mIconObjectId,
        totalSeconds: players.reduce(
          (total, player) => total + player.seconds,
          0,
        ),
        players,
      };
    })
    .sort(
      (a, b) => b.totalSeconds - a.totalSeconds || a.name.localeCompare(b.name),
    ) satisfies AdminPlaytimeGame[];
});
