import type { Component } from "vue";

export type NavigationItem = {
  prefix: string;
  route: string;
  label: string;
};

export type QuickActionNav = {
  icon: Component;
  notifications?: number;
  action: () => Promise<void>;
};

export type User = {
  id: string;
  username: string;
  admin: boolean;
  displayName: string;
  profilePictureObjectId: string;
};

type UmuState = "Installed" | "NotInstalled" | "NotNeeded";

export type AppState = {
  status: AppStatus;
  umuState: UmuState;
  user?: User;
};

export type Game = {
  id: string;
  type: "Game" | "Executor" | "Redist";
  mName: string;
  mShortDescription: string;
  mDescription: string;
  mIconObjectId: string;
  mBannerObjectId: string;
  mCoverObjectId: string;
  mImageLibraryObjectIds: string[];
  mImageCarouselObjectIds: string[];
  playtime: Array<{ seconds: number }>;
};

export type Collection = {
  id: string;
  name: string;
  isDefault: boolean;
  isTools?: boolean;
  entries: Array<{ gameId: string; game: Game }>;
};

export type PostInstallScript = {
  scriptId: string;
  command: string;
  platform: string;
  hostPlatform: string;
  installMode: "Native" | "ProtonPrefix";
  position: number;
  required: boolean;
};

export type PendingPostInstallScript = PostInstallScript & {
  fingerprint: string;
  lastError: string | null;
};

export type PostInstallRunReport = {
  results: Array<{
    scriptId: string;
    success: boolean;
    error: string | null;
  }>;
};

export type SetupConfiguration = {
  setupId: string;
  command: string;
  platform: string;
  hostPlatform: string;
  installMode: "Native" | "ProtonPrefix" | "Apk";
  position: number;
};

export type PendingSetup = SetupConfiguration & {
  fingerprint: string;
  lastError: string | null;
};

export type SetupRunReport = {
  results: Array<{
    setupId: string;
    success: boolean;
    error: string | null;
  }>;
};

export type UninstallConfiguration = {
  uninstallId: string;
  command: string;
  platform: string;
  hostPlatform: string;
  installMode: "Native" | "ProtonPrefix";
};

export type PendingUninstallConfiguration = UninstallConfiguration & {
  fingerprint: string;
};

export type UninstallError = {
  kind:
    | "invalidState"
    | "confirmationRequired"
    | "uninstallerFailed"
    | "deletionFailed";
  message: string;
};

export type GameVersion = {
  userConfiguration: {
    launchTemplate: string;
    overrideProtonPath: string;
    overrideHandler: string | undefined;
    enableUpdates: boolean;
    manualLaunchExecutable: boolean;
  };
  setups: Array<SetupConfiguration>;
  launches: Array<{ platform: string }>;
  postInstallScripts: Array<PostInstallScript>;
  uninstallConfigurations: Array<UninstallConfiguration>;
};

export enum AppStatus {
  NotConfigured = "NotConfigured",
  Offline = "Offline",
  SignedOut = "SignedOut",
  SignedIn = "SignedIn",
  SignedInNeedsReauth = "SignedInNeedsReauth",
  ServerUnavailable = "ServerUnavailable",
}

export type EmptyGameStatusEnum =
  | "Remote"
  | "Queued"
  | "Downloading"
  | "Validating"
  | "Updating"
  | "Uninstalling"
  | "Running";

export enum InstalledType {
  PartiallyInstalled = "PartiallyInstalled",
  SetupRequired = "SetupRequired",
  Installed = "Installed",
}

export interface InstalledGameStatusData {
  install_type: { type: InstalledType };
  version_id: string;
  install_dir: string;
  update_available: boolean;
}

export type GameStatus =
  | {
      type: EmptyGameStatusEnum;
    }
  | ({
      type: "Installed";
    } & InstalledGameStatusData);

export type GameStatusEnum = GameStatus["type"];

export type RawGameStatus = [GameStatus | null, GameStatus | null];

export enum DownloadableType {
  Game = "Game",
  Tool = "Tool",
  DLC = "DLC",
  Mod = "Mod",
}

export type DownloadableMetadata = {
  id: string;
  version: string;
  downloadType: DownloadableType;
};

export type RedistributableBehavior = "auto" | "ask" | "never";
export type PostInstallBehavior = "auto" | "ask" | "never";

export type Settings = {
  autostart: boolean;
  maxDownloadThreads: number;
  forceOffline: boolean;
  redistributableBehavior: RedistributableBehavior;
  postInstallBehavior: PostInstallBehavior;
};
