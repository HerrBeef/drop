import prisma from "../db/database";
import type { AuditLogEntryDto, PaginatedResult } from "./types";

/**
 * Audit log domain service.
 *
 * Provides paginated, filterable access to the audit log for administrators.
 * Transport layers call this service rather than querying prisma directly.
 */
class AuditService {
  /**
   * Search the audit log with filters and pagination.
   */
  async search(options: {
    page?: number;
    pageSize?: number;
    eventName?: string;
    userId?: string;
    success?: boolean;
    includeUser?: boolean;
  }): Promise<PaginatedResult<AuditLogEntryDto>> {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, options.pageSize ?? 50));

    const where: Record<string, unknown> = {};
    if (options.eventName) {
      where.eventName = { startsWith: options.eventName };
    }
    if (options.userId) {
      where.userId = options.userId;
    }
    if (options.success !== undefined) {
      where.success = options.success;
    }

    const includeUser = options.includeUser ?? false;

    const [total, entries] = await Promise.all([
      prisma.auditLogEntry.count({ where }),
      prisma.auditLogEntry.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: includeUser
          ? {
              user: { select: { id: true, username: true, displayName: true } },
            }
          : undefined,
      }),
    ]);

    return {
      entries: entries.map((e) => {
        const dto: AuditLogEntryDto = {
          id: e.id,
          eventName: e.eventName,
          description: e.description,
          metadata: e.metadata as Record<string, unknown> | undefined,
          success: e.success,
          createdAt: e.createdAt,
          userId: e.userId ?? undefined,
        };
        if (includeUser) {
          const withUser = e as typeof e & {
            user: { id: string; username: string; displayName: string } | null;
          };
          if (withUser.user) {
            dto.user = withUser.user;
          }
        }
        return dto;
      }),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }
}

export const auditService = new AuditService();
export default auditService;
