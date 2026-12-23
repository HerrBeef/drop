import type { H3Event } from "h3";
import { getRequestIP } from "h3";
import type { InputJsonValue } from "@prisma/client/runtime/client";
import prisma from "../db/database";
import { logger } from "../logging";
import type { AuditEventName } from "./events";

const FLUSH_INTERVAL_MS = 5_000;
const FLUSH_THRESHOLD = 100;

interface BufferedAuditEntry {
  eventName: string;
  description: string;
  metadata?: Record<string, unknown>;
  success: boolean;
  userId?: string;
  ipAddress?: string;
  createdAt: Date;
}

export interface AuditLogOptions {
  description: string;
  metadata?: Record<string, unknown>;
  success?: boolean;
  userId?: string | null;
  ipAddress?: string;
}

/**
 * Buffered audit logger.
 *
 * Events are pushed onto an in-memory buffer and flushed to the database
 * in batches — either when the buffer reaches FLUSH_THRESHOLD entries or
 * every FLUSH_INTERVAL_MS milliseconds, whichever comes first.
 *
 * log() is fire-and-forget: it never blocks the caller and never throws.
 * Returns immediately after pushing to the buffer.
 */
class AuditHandler {
  private buffer: BufferedAuditEntry[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private flushing = false;

  constructor() {
    this.flushTimer = setInterval(() => {
      this.flush().catch((e) =>
        logger.error(e, "failed to flush audit log buffer"),
      );
    }, FLUSH_INTERVAL_MS);
    // don't keep the process alive just for the flush timer
    if (typeof this.flushTimer.unref === "function") this.flushTimer.unref();
  }

  /**
   * Record an audit event. Fire-and-forget — never throws, never blocks.
   */
  log(eventName: AuditEventName, options: AuditLogOptions): void {
    try {
      this.buffer.push({
        eventName,
        description: options.description,
        metadata: options.metadata,
        success: options.success ?? true,
        userId: options.userId ?? undefined,
        ipAddress: options.ipAddress,
        createdAt: new Date(),
      });

      if (this.buffer.length >= FLUSH_THRESHOLD) {
        this.flush().catch((e) =>
          logger.error(e, "failed to flush audit log buffer"),
        );
      }
    } catch (e) {
      logger.error(e, "failed to buffer audit event");
    }
  }

  /**
   * Convenience wrapper: extract userId + IP from the request context
   * and record the event. Still fire-and-forget.
   */
  async logFromRequest(
    h3: H3Event,
    eventName: AuditEventName,
    options: Omit<AuditLogOptions, "userId" | "ipAddress"> & {
      userId?: string | null;
    },
  ): Promise<void> {
    try {
      let userId: string | null | undefined = options.userId;
      if (userId === undefined) {
        try {
          // Dynamic import to avoid pulling the aclManager → sessionHandler →
          // cacheHandler chain at module load time (breaks test environments)
          const { default: aclManager } = await import("../acls");
          userId = await aclManager.getUserIdACL(h3, []);
        } catch {
          userId = null;
        }
      }

      let ipAddress: string | undefined;
      try {
        ipAddress = getRequestIP(h3, { xForwardedFor: true });
      } catch {
        ipAddress = undefined;
      }

      this.log(eventName, {
        ...options,
        userId,
        ipAddress,
      });
    } catch (e) {
      logger.error(e, "failed to record audit event from request");
    }
  }

  /**
   * Flush all buffered entries to the database in a single batch write.
   */
  async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;

    this.flushing = true;
    const entries = this.buffer.splice(0, this.buffer.length);

    try {
      await prisma.auditLogEntry.createMany({
        data: entries.map((e) => ({
          eventName: e.eventName,
          description: e.description,
          metadata: (e.metadata ?? undefined) as InputJsonValue | undefined,
          success: e.success,
          userId: e.userId,
          ipAddress: e.ipAddress,
          createdAt: e.createdAt,
        })),
      });
    } catch (e) {
      // put entries back at the front of the buffer for retry on next flush
      this.buffer.unshift(...entries);
      logger.error(e, "failed to write audit log batch, will retry");
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Stop the flush timer and flush remaining entries. Called on shutdown.
   */
  async close(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
  }
}

export const auditHandler = new AuditHandler();
export default auditHandler;
