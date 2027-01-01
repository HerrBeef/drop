/**
 * Shared domain-service types.
 *
 * These DTOs are transport-agnostic: they are returned by domain services
 * and can be consumed by REST handlers, MCP tools, or any other caller.
 * Transport layers must not contain business logic — they call these
 * services and serialize the results.
 */

/** Instance status overview. */
export interface InstanceStatus {
  appName: string;
  version: string;
  gitRef: string;
  externalUrl: string;
  serverName: string;
  uptime: number;
}

/** A single running or historical task, sanitized for the caller. */
export interface TaskSummary {
  id: string;
  name: string;
  taskGroup: string;
  success: boolean;
  progress: number;
  started: string;
  ended?: string;
  error?: { title: string; description: string };
}

/** Detailed task information including log entries. */
export interface TaskDetail extends TaskSummary {
  log: string[];
  actions: string[];
}

/** Paginated result wrapper. */
export interface PaginatedResult<T> {
  entries: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Audit log entry as returned by the audit service. */
export interface AuditLogEntryDto {
  id: string;
  eventName: string;
  description: string;
  metadata?: Record<string, unknown>;
  success: boolean;
  createdAt: Date;
  userId?: string;
  /** Included only when the caller requests user details (admin REST). */
  user?: { id: string; username: string; displayName: string };
}

/** Sanitized configuration value — secrets are never included. */
export interface ConfigValue {
  key: string;
  value: unknown;
  sensitivity: "public" | "internal" | "secret";
}

/** User profile as seen by the authenticated user themselves. */
export interface OwnUserProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  admin: boolean;
  profilePictureObjectId: string;
}

/**
 * Minimized session DTO. Never includes the raw session token or
 * session data — only safe metadata for display/diagnostics.
 */
export interface OwnSessionDto {
  /** Truncated token hint for identification (first 8 chars), not the full token. */
  tokenHint: string;
  expiresAt: Date;
}

/**
 * Minimized client DTO. Excludes secrets and sensitive fields.
 */
export interface OwnClientDto {
  id: string;
  name: string;
  platform: string;
  capabilities: string[];
  lastConnected: Date;
}
