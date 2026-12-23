import { type } from "arktype";
import { applicationSettings } from "~/server/internal/config/application-configuration";
import { ps3netsrvManager } from "~/server/internal/ps3netsrv";
import { readDropValidatedBody } from "~/server/arktype";
import { defineEventHandler, createError } from "h3";
import aclManager from "~/server/internal/acls";
import objectHandler from "~/server/internal/objects";
import type { Settings } from "~/server/internal/utils/types";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

const UpdateSettings = type({
  "store?": {
    showGamePanelTextDecoration: "boolean",
  },
  "generalSettings?": {
    serverName: "string",
    mLogoObjectId: "string | null",
  },
  "ps3netsrv?": {
    enabled: "boolean",
    bindAddress: "string",
    port: "number",
  },
  "auditLogs?": {
    cleanupEnabled: "boolean",
    retentionDays: "number",
    cleanupIntervalHours: "number",
  },
});

export default defineEventHandler<{ body: typeof UpdateSettings.infer }>(
  async (h3): Promise<Settings> => {
    const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
    if (!allowed) throw createError({ statusCode: 403 });

    const body = await readDropValidatedBody(h3, UpdateSettings);

    if (body.store) {
      await applicationSettings.set(
        "showGamePanelTextDecoration",
        body.store.showGamePanelTextDecoration,
      );
    }
    if (body.generalSettings) {
      const previousMLogoObjectId =
        await applicationSettings.get("mLogoObjectId");
      await applicationSettings.set(
        "serverName",
        body.generalSettings.serverName,
      );
      if (body.generalSettings.mLogoObjectId !== previousMLogoObjectId) {
        if (previousMLogoObjectId) {
          await objectHandler.deleteAsSystem(previousMLogoObjectId);
        }
        applicationSettings.set(
          "mLogoObjectId",
          body.generalSettings.mLogoObjectId || null,
        );
      }
    }
    if (body.ps3netsrv) {
      if (
        !Number.isInteger(body.ps3netsrv.port) ||
        body.ps3netsrv.port < 1 ||
        body.ps3netsrv.port > 65535
      ) {
        throw createError({
          statusCode: 400,
          statusMessage:
            "ps3netsrv port must be an integer between 1 and 65535",
        });
      }
      if (body.ps3netsrv.bindAddress.trim().length === 0) {
        throw createError({
          statusCode: 400,
          statusMessage: "ps3netsrv bind address must not be empty",
        });
      }

      await applicationSettings.set("ps3netsrvEnabled", body.ps3netsrv.enabled);
      await applicationSettings.set(
        "ps3netsrvBindAddress",
        body.ps3netsrv.bindAddress.trim(),
      );
      await applicationSettings.set("ps3netsrvPort", body.ps3netsrv.port);

      await ps3netsrvManager.applySettings();
    }
    if (body.auditLogs) {
      if (
        !Number.isInteger(body.auditLogs.retentionDays) ||
        body.auditLogs.retentionDays < 1
      ) {
        throw createError({
          statusCode: 400,
          statusMessage: "retentionDays must be a positive integer",
        });
      }
      if (
        !Number.isInteger(body.auditLogs.cleanupIntervalHours) ||
        body.auditLogs.cleanupIntervalHours < 1
      ) {
        throw createError({
          statusCode: 400,
          statusMessage: "cleanupIntervalHours must be a positive integer",
        });
      }

      await applicationSettings.set(
        "auditLogCleanupEnabled",
        body.auditLogs.cleanupEnabled,
      );
      await applicationSettings.set(
        "auditLogRetentionDays",
        body.auditLogs.retentionDays,
      );
      await applicationSettings.set(
        "auditLogCleanupIntervalHours",
        body.auditLogs.cleanupIntervalHours,
      );
    }

    auditHandler.logFromRequest(h3, AuditEvent.AdminSettingsSave, {
      description: `Settings saved. Changed sections: ${Object.keys(body).join(", ")}`,
      metadata: { changedSections: Object.keys(body) },
    });

    return await applicationSettings.getSettings();
  },
);
