import prisma from "../db/database";
import type {
  OwnUserProfile,
  OwnSessionDto,
  OwnClientDto,
  PaginatedResult,
  AuditLogEntryDto,
} from "./types";

/**
 * Account domain service.
 *
 * Provides transport-agnostic access to the authenticated user's own
 * profile, sessions, clients, notifications, and audit history.
 * End-user identity is always derived from the authenticated principal —
 * callers can never supply an arbitrary target user ID.
 */
class AccountService {
  /**
   * Get the authenticated user's own profile.
   */
  async getOwnProfile(userId: string): Promise<OwnUserProfile | undefined> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        email: true,
        admin: true,
        profilePictureObjectId: true,
      },
    });
    if (!user) return undefined;
    return user;
  }

  /**
   * Get the authenticated user's own audit history, paginated.
   */
  async getOwnAuditLog(
    userId: string,
    options: {
      page?: number;
      pageSize?: number;
      eventName?: string;
    } = {},
  ): Promise<PaginatedResult<AuditLogEntryDto>> {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(200, Math.max(1, options.pageSize ?? 50));

    const where: Record<string, unknown> = { userId };
    if (options.eventName) {
      where.eventName = { startsWith: options.eventName };
    }

    const [total, entries] = await Promise.all([
      prisma.auditLogEntry.count({ where }),
      prisma.auditLogEntry.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      entries: entries.map((e) => ({
        id: e.id,
        eventName: e.eventName,
        description: e.description,
        metadata: e.metadata as Record<string, unknown> | undefined,
        success: e.success,
        createdAt: e.createdAt,
        userId: e.userId ?? undefined,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Get the authenticated user's active sessions.
   * Returns minimized DTOs — raw session tokens and session data are
   * never exposed through this service.
   */
  async getOwnSessions(userId: string): Promise<OwnSessionDto[]> {
    const sessions = await prisma.session.findMany({
      where: { userId },
      select: {
        token: true,
        expiresAt: true,
      },
    });
    return sessions.map((s) => ({
      tokenHint: s.token.substring(0, 8),
      expiresAt: s.expiresAt,
    }));
  }

  /**
   * Get the authenticated user's registered clients.
   * Returns minimized DTOs without sensitive fields.
   */
  async getOwnClients(userId: string): Promise<OwnClientDto[]> {
    const clients = await prisma.client.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        platform: true,
        capabilities: true,
        lastConnected: true,
      },
    });
    return clients.map((c) => ({
      id: c.id,
      name: c.name,
      platform: c.platform,
      capabilities: c.capabilities,
      lastConnected: c.lastConnected,
    }));
  }

  /**
   * Get the authenticated user's notifications, paginated.
   */
  async getOwnNotifications(
    userId: string,
    options: { page?: number; pageSize?: number } = {},
  ) {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));

    const [total, entries] = await Promise.all([
      prisma.notification.count({ where: { userId } }),
      prisma.notification.findMany({
        where: { userId },
        orderBy: { created: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      entries,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }
}

export const accountService = new AccountService();
export default accountService;
