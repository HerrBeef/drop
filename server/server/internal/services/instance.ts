import { systemConfig } from "../config/sys-conf";
import { applicationSettings } from "../config/application-configuration";
import type { InstanceStatus } from "./types";

const startedAt = Date.now();

/**
 * Instance status domain service.
 * Provides a transport-agnostic view of the server's identity and health.
 */
class InstanceService {
  async getStatus(): Promise<InstanceStatus> {
    return {
      appName: "Headwater",
      version: systemConfig.getHeadwaterVersion(),
      gitRef: systemConfig.getGitRef(),
      externalUrl: systemConfig.getExternalUrl(),
      serverName: await applicationSettings.get("serverName"),
      uptime: Math.floor((Date.now() - startedAt) / 1000),
    };
  }
}

export const instanceService = new InstanceService();
export default instanceService;
