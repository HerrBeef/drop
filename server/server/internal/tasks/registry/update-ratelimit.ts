import prisma from "../../db/database";
import { logger } from "~/server/internal/logging";

const TASK_GROUP = "check:update";
const BASE_BACKOFF_MS = 60 * 60 * 1000; // 1 hour
const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface RateLimitResult {
  allowed: boolean;
  reason?: string;
  nextAllowedAt?: Date;
  consecutiveFailures: number;
}

/**
 * Checks whether the update check is allowed to run based on recent failure history.
 * Uses exponential backoff: after N consecutive failures, waits min(2^N * 1h, 24h).
 *
 * This prevents hammering the GitHub API in crashloop scenarios where the
 * server restarts repeatedly and the scheduled task fires on each boot.
 */
export async function checkUpdateRateLimit(): Promise<RateLimitResult> {
  const recentTasks = await prisma.task.findMany({
    where: { taskGroup: TASK_GROUP },
    orderBy: { started: "desc" },
    take: 10,
    select: {
      success: true,
      started: true,
      ended: true,
    },
  });

  if (recentTasks.length === 0) {
    return { allowed: true, consecutiveFailures: 0 };
  }

  // Count consecutive failures from most recent
  let consecutiveFailures = 0;
  for (const task of recentTasks) {
    if (task.success) break;
    consecutiveFailures++;
  }

  // If the most recent task succeeded, we're clear to run
  if (consecutiveFailures === 0) {
    return { allowed: true, consecutiveFailures: 0 };
  }

  const mostRecent = recentTasks[0];
  const lastAttempt = mostRecent.ended ?? mostRecent.started;
  const backoffMs = Math.min(
    BASE_BACKOFF_MS * Math.pow(2, consecutiveFailures - 1),
    MAX_BACKOFF_MS,
  );
  const nextAllowedAt = new Date(lastAttempt.getTime() + backoffMs);
  const now = new Date();

  if (now < nextAllowedAt) {
    const remainingMs = nextAllowedAt.getTime() - now.getTime();
    const remainingMinutes = Math.ceil(remainingMs / (60 * 1000));
    const reason = `Rate limited: ${consecutiveFailures} consecutive failure(s). Next attempt in ${remainingMinutes} minute(s).`;
    logger.warn({ consecutiveFailures, nextAllowedAt }, reason);
    return {
      allowed: false,
      reason,
      nextAllowedAt,
      consecutiveFailures,
    };
  }

  return { allowed: true, consecutiveFailures };
}
