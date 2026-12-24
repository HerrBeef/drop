export type PlatformInput = "windows" | "linux" | "macos";
export type SourceTypeInput = "server" | "url" | "manual";
export type InstallModeInput = "native" | "proton-prefix";
export type DetectionTypeInput =
  | "file"
  | "registry"
  | "command"
  | "proton-file";

export interface RedistributablePlatformInput {
  platform: PlatformInput;
  hostPlatform?: PlatformInput;
  sourceType: SourceTypeInput;
  objectId?: string;
  downloadUrl?: string;
  sha256?: string;
  size?: number;
  installCommand: string;
  installMode?: InstallModeInput;
  detectionType?: DetectionTypeInput;
  detectionValue: string;
}

export function mapPlatform(
  platform: PlatformInput,
): "Windows" | "Linux" | "macOS" {
  switch (platform) {
    case "windows":
      return "Windows";
    case "linux":
      return "Linux";
    case "macos":
      return "macOS";
  }
}

export function mapPlatformConfig(config: RedistributablePlatformInput) {
  return {
    platform: mapPlatform(config.platform),
    hostPlatform: mapPlatform(config.hostPlatform ?? config.platform),
    sourceType:
      config.sourceType === "server"
        ? ("Server" as const)
        : config.sourceType === "url"
          ? ("Url" as const)
          : ("Manual" as const),
    objectId: config.objectId,
    downloadUrl: config.downloadUrl,
    sha256: config.sha256,
    size: config.size,
    installCommand: config.installCommand,
    installMode:
      config.installMode === "proton-prefix"
        ? ("ProtonPrefix" as const)
        : ("Native" as const),
    detectionType:
      config.detectionType === "registry"
        ? ("Registry" as const)
        : config.detectionType === "command"
          ? ("Command" as const)
          : config.detectionType === "proton-file"
            ? ("ProtonFile" as const)
            : ("File" as const),
    detectionValue: config.detectionValue,
  };
}
