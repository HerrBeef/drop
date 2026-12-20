import { applicationSettings } from "../config/application-configuration";
import { logger } from "../logging";
import { Ps3netsrvServer } from "./server";
import { LibraryVfs } from "./vfs";

/**
 * Manages the lifecycle of the ps3netsrv server based on the application
 * settings. The service is disabled by default and binds to loopback unless
 * configured otherwise, since the ps3netsrv protocol has no authentication.
 */
class Ps3netsrvManager {
  private server: Ps3netsrvServer | null = null;

  get running(): boolean {
    return this.server?.running ?? false;
  }

  address() {
    return this.server?.address() ?? null;
  }

  async applySettings(): Promise<void> {
    await this.stop();

    const enabled = await applicationSettings.get("ps3netsrvEnabled");
    if (!enabled) return;

    const host = await applicationSettings.get("ps3netsrvBindAddress");
    const port = await applicationSettings.get("ps3netsrvPort");

    try {
      const server = new Ps3netsrvServer(new LibraryVfs());
      await server.start(port, host);
      this.server = server;
    } catch (e) {
      logger.error(`Failed to start ps3netsrv on ${host}:${port}: ${e}`);
      this.server = null;
    }
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await this.server.stop();
    this.server = null;
  }
}

export const ps3netsrvManager = new Ps3netsrvManager();
