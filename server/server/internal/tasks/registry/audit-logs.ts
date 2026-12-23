import prisma from "~/server/internal/db/database";
import { applicationSettings } from "~/server/internal/config/application-configuration";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import { defineDropTask } from "..";

export default defineDropTask({
  buildId: () => `cleanup:audit-logs:${new Date().toISOString()}`,
  name: "Cleanup Audit Logs",
  acls: ["system:maintenance:read"],
  taskGroup: "cleanup:audit-logs",
  async run({ progress, logger }) {
    const enabled = await applicationSettings.get("auditLogCleanupEnabled");
    if (!enabled) {
      logger.info("Audit log cleanup is disabled, skipping");
      progress(100);
      return;
    }

    const retentionDays = await applicationSettings.get(
      "auditLogRetentionDays",
    );
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - retentionDays);

    logger.info(
      `Cleaning up audit logs older than ${retentionDays} days (before ${cutoff.toISOString()})`,
    );
    progress(25);

    const { count } = await prisma.auditLogEntry.deleteMany({
      where: {
        createdAt: { lt: cutoff },
      },
    });

    logger.info(`Deleted ${count} audit log entries`);
    progress(100);

    // Log the cleanup itself (this entry will be subject to future cleanups)
    auditHandler.log(AuditEvent.AdminTasksAutomaticRun, {
      description: `Audit log cleanup completed. Deleted ${count} entries older than ${retentionDays} days.`,
      metadata: { deletedCount: count, retentionDays },
    });
  },
});
