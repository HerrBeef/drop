import auditHandler from "../internal/audit";
import taskHandler from "../internal/tasks";
import { applicationSettings } from "../internal/config/application-configuration";
import prisma from "../internal/db/database";
import { logger } from "../internal/logging";

const SCHEDULER_CHECK_INTERVAL_MS = 60 * 60 * 1000; // check every hour

export default defineNitroPlugin(async (nitro) => {
  // Periodically check if audit log cleanup is due based on configured interval
  const schedulerTimer = setInterval(async () => {
    try {
      const enabled = await applicationSettings.get("auditLogCleanupEnabled");
      if (!enabled) return;

      const intervalHours = await applicationSettings.get(
        "auditLogCleanupIntervalHours",
      );
      const intervalMs = intervalHours * 60 * 60 * 1000;

      const lastRun = await prisma.task.findFirst({
        where: { taskGroup: "cleanup:audit-logs" },
        orderBy: { ended: "desc" },
      });

      if (lastRun?.ended) {
        const elapsed = Date.now() - lastRun.ended.getTime();
        if (elapsed < intervalMs) return;
      }

      logger.info("Triggering scheduled audit log cleanup");
      await taskHandler.runTaskGroupByName("cleanup:audit-logs");
    } catch (e) {
      logger.error(e, "failed to check audit log cleanup schedule");
    }
  }, SCHEDULER_CHECK_INTERVAL_MS);

  if (typeof schedulerTimer.unref === "function") schedulerTimer.unref();

  nitro.hooks.hookOnce("close", async () => {
    clearInterval(schedulerTimer);
    await auditHandler.close();
  });
});
