import { applicationSettings } from "../config/application-configuration";
import type { Settings } from "../utils/types";
import type { ConfigValue } from "./types";

/**
 * Configuration domain service.
 *
 * Exposes sanitized configuration values. Secret values are never returned —
 * only their presence/status is reported. Transport layers (REST, MCP) call
 * this service rather than reading applicationSettings directly.
 */
class ConfigurationService {
  /**
   * Get the full settings object for REST handlers that need the
   * complete configuration shape (e.g. the settings UI endpoint).
   */
  async getSettings(): Promise<Settings> {
    return applicationSettings.getSettings();
  }

  /**
   * Get sanitized current configuration values.
   * Secret fields are reported as "configured" / "not-configured" only.
   */
  async getSanitizedValues(): Promise<ConfigValue[]> {
    const settings = await applicationSettings.getSettings();
    return [
      {
        key: "serverName",
        value: settings.generalSettings.serverName,
        sensitivity: "public",
      },
      {
        key: "mLogoObjectId",
        value: settings.generalSettings.mLogoObjectId,
        sensitivity: "internal",
      },
      {
        key: "showGamePanelTextDecoration",
        value: settings.store.showGamePanelTextDecoration,
        sensitivity: "public",
      },
      {
        key: "ps3netsrv.enabled",
        value: settings.ps3netsrv.enabled,
        sensitivity: "internal",
      },
      {
        key: "ps3netsrv.bindAddress",
        value: settings.ps3netsrv.bindAddress,
        sensitivity: "internal",
      },
      {
        key: "ps3netsrv.port",
        value: settings.ps3netsrv.port,
        sensitivity: "internal",
      },
      {
        key: "auditLogs.cleanupEnabled",
        value: settings.auditLogs.cleanupEnabled,
        sensitivity: "internal",
      },
      {
        key: "auditLogs.retentionDays",
        value: settings.auditLogs.retentionDays,
        sensitivity: "internal",
      },
      {
        key: "auditLogs.cleanupIntervalHours",
        value: settings.auditLogs.cleanupIntervalHours,
        sensitivity: "internal",
      },
    ];
  }
}

export const configurationService = new ConfigurationService();
export default configurationService;
