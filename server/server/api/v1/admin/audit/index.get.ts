import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["audit:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const query = getQuery(h3);

  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number(query.pageSize) || DEFAULT_PAGE_SIZE),
  );

  const where: Record<string, unknown> = {};

  if (typeof query.eventName === "string" && query.eventName.length > 0) {
    where.eventName = { startsWith: query.eventName };
  }
  if (typeof query.userId === "string" && query.userId.length > 0) {
    where.userId = query.userId;
  }
  if (query.success === "true") {
    where.success = true;
  } else if (query.success === "false") {
    where.success = false;
  }

  const [total, entries] = await Promise.all([
    prisma.auditLogEntry.count({ where }),
    prisma.auditLogEntry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        user: {
          select: { id: true, username: true, displayName: true },
        },
      },
    }),
  ]);

  return {
    entries,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
});
