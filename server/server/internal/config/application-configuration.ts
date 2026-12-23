import type { ApplicationSettingsModel } from "~/prisma/client/models";
import prisma from "../db/database";
import type { Settings } from "../utils/types";

class ApplicationConfiguration {
  // Reference to the currently selected application configuration
  private currentApplicationSettings: ApplicationSettingsModel | undefined =
    undefined;

  // Shared in-flight initialisation, so concurrent callers cannot race to
  // insert the initial row and collide on the timestamp primary key (P2002).
  private initPromise: Promise<void> | undefined = undefined;

  private async save() {
    await this.init();

    const deepAppConfigCopy: Omit<ApplicationSettingsModel, "timestamp"> & {
      timestamp?: Date;
    } = JSON.parse(JSON.stringify(this.currentApplicationSettings));

    delete deepAppConfigCopy["timestamp"];

    await prisma.applicationSettings.create({
      data: deepAppConfigCopy,
    });
  }

  private init(): Promise<void> {
    if (this.currentApplicationSettings !== undefined) {
      return Promise.resolve();
    }
    this.initPromise ??= this.doInit().catch((e) => {
      // Allow a later call to retry after a failed initialisation.
      this.initPromise = undefined;
      throw e;
    });
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    const applicationSettingsCount = await prisma.applicationSettings.count({});
    if (applicationSettingsCount > 0) {
      await this.pullConfiguration();
    } else {
      await this.initialiseConfiguration();
    }
  }

  // Default application configuration
  async initialiseConfiguration() {
    const initialState = await prisma.applicationSettings.create({
      data: {
        metadataProviders: [],
      },
    });

    this.currentApplicationSettings = initialState;
  }

  async pullConfiguration() {
    const latestState = await prisma.applicationSettings.findFirst({
      orderBy: {
        timestamp: "desc",
      },
    });

    if (!latestState) throw new Error("No application configuration to pull");

    this.currentApplicationSettings = latestState;
  }

  async set<T extends keyof ApplicationSettingsModel>(
    key: T,
    value: ApplicationSettingsModel[T],
  ) {
    await this.init();
    if (!this.currentApplicationSettings)
      throw new Error("Somehow, failed to initialise application settings");

    if (this.currentApplicationSettings[key] !== value) {
      this.currentApplicationSettings[key] = value;

      await this.save();
    }
  }

  async get<T extends keyof ApplicationSettingsModel>(
    key: T,
  ): Promise<ApplicationSettingsModel[T]> {
    await this.init();
    if (!this.currentApplicationSettings)
      throw new Error("Somehow, failed to initialise application settings");

    return this.currentApplicationSettings[key];
  }

  async getSettings(): Promise<Settings> {
    return {
      store: {
        showGamePanelTextDecoration: await applicationSettings.get(
          "showGamePanelTextDecoration",
        ),
      },
      generalSettings: {
        serverName: await applicationSettings.get("serverName"),
        mLogoObjectId: await applicationSettings.get("mLogoObjectId"),
      },
      ps3netsrv: {
        enabled: await applicationSettings.get("ps3netsrvEnabled"),
        bindAddress: await applicationSettings.get("ps3netsrvBindAddress"),
        port: await applicationSettings.get("ps3netsrvPort"),
      },
      auditLogs: {
        cleanupEnabled: await applicationSettings.get("auditLogCleanupEnabled"),
        retentionDays: await applicationSettings.get("auditLogRetentionDays"),
        cleanupIntervalHours: await applicationSettings.get(
          "auditLogCleanupIntervalHours",
        ),
      },
    };
  }
}

export const applicationSettings = new ApplicationConfiguration();
