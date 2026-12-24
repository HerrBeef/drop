export type PlatformInput = "windows" | "linux" | "macos";
export type SourceTypeInput = "server" | "url" | "manual";
export type InstallModeInput = "native" | "proton-prefix";
export type PackageFormatInput = "tar" | "deb" | "rpm" | "appimage";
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
  installCommand?: string;
  installMode?: InstallModeInput;
  packageFormat?: PackageFormatInput;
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

function mapPackageFormat(
  format: PackageFormatInput,
): "Tar" | "Deb" | "Rpm" | "AppImage" {
  switch (format) {
    case "tar":
      return "Tar";
    case "deb":
      return "Deb";
    case "rpm":
      return "Rpm";
    case "appimage":
      return "AppImage";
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
    installCommand: config.installCommand ?? "",
    installMode:
      config.installMode === "proton-prefix"
        ? ("ProtonPrefix" as const)
        : ("Native" as const),
    packageFormat: config.packageFormat
      ? mapPackageFormat(config.packageFormat)
      : null,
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

export function validatePlatformConfig(
  config: RedistributablePlatformInput,
  path: string,
): string[] {
  const errors: string[] = [];
  const installCommand = config.installCommand ?? "";
  const hostPlatform = config.hostPlatform ?? config.platform;

  if (installCommand.length > 2000) {
    errors.push(`${path}.installCommand must be at most 2000 characters`);
  }
  if (
    config.packageFormat &&
    config.sha256 !== undefined &&
    !/^[a-fA-F0-9]{64}$/.test(config.sha256)
  ) {
    errors.push(`${path}.sha256 must contain exactly 64 hex characters`);
  }

  if (!config.packageFormat) {
    if (!installCommand.trim()) {
      errors.push(`${path}.installCommand is required for custom installs`);
    }
    return errors;
  }

  if (config.platform !== "linux" || hostPlatform !== "linux") {
    errors.push(
      `${path}.packageFormat requires Linux target and host platforms`,
    );
  }
  if ((config.installMode ?? "native") !== "native") {
    errors.push(`${path}.packageFormat requires native install mode`);
  }
  if (config.sourceType === "manual") {
    errors.push(`${path}.packageFormat requires a URL or server source`);
  }
  if (config.sourceType === "url" && !config.downloadUrl?.trim()) {
    errors.push(`${path}.downloadUrl is required for URL sources`);
  }
  if (config.sourceType === "server" && !config.objectId?.trim()) {
    errors.push(`${path}.objectId is required for server sources`);
  }
  if (!config.sha256) {
    errors.push(`${path}.sha256 is required for built-in package formats`);
  }
  if (installCommand) {
    errors.push(`${path}.installCommand must be empty for built-in formats`);
  }
  if (!["file", "command"].includes(config.detectionType ?? "file")) {
    errors.push(`${path}.packageFormat supports file or command detection`);
  }

  return errors;
}
