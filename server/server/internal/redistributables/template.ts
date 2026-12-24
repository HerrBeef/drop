import { type } from "arktype";
import { throwingArktype } from "~/server/arktype";
import {
  mapPlatformConfig,
  validatePlatformConfig,
} from "~/server/internal/redistributables/shared";

export const communityTemplateSchema = type({
  schemaVersion: "number",
  id: "string",
  name: "string",
  version: "string",
  publisher: "string",
  description: "string",
  category: "'runtime' | 'driver' | 'library' | 'tool' | 'other'",
  "notes?": "string",
  platforms: type({
    platform: "'windows' | 'linux' | 'macos'",
    "hostPlatform?": "'windows' | 'linux' | 'macos'",
    sourceType: "'server' | 'url' | 'manual'",
    "objectId?": "string",
    "downloadUrl?": "string",
    "sha256?": "string",
    "size?": "number",
    "installCommand?": "string",
    installMode: "'native' | 'proton-prefix'",
    "packageFormat?": "'tar' | 'deb' | 'rpm' | 'appimage'",
    detectionType: "'file' | 'registry' | 'command' | 'proton-file'",
    detectionValue: "string",
  }).array(),
})
  .configure(throwingArktype)
  .onDeepUndeclaredKey("reject");

export type CommunityTemplate = typeof communityTemplateSchema.infer;

export const communityTemplateImportSchema = type({
  sourceUrl: "string > 0",
  template: communityTemplateSchema,
})
  .configure(throwingArktype)
  .onDeepUndeclaredKey("reject");

export type CommunityTemplateImport =
  typeof communityTemplateImportSchema.infer;

function validateRequiredString(
  errors: string[],
  value: string,
  field: string,
  maxLength: number,
) {
  if (!value.trim()) errors.push(`${field} must not be empty`);
  if (value.length > maxLength) {
    errors.push(`${field} must be at most ${maxLength} characters`);
  }
}

function validateHttpsUrl(
  errors: string[],
  value: string,
  field: string,
  maxLength?: number,
) {
  if (maxLength !== undefined && value.length > maxLength) {
    errors.push(`${field} must be at most ${maxLength} characters`);
  }
  if (!value.startsWith("https://") || /\s/.test(value)) {
    errors.push(`${field} must be an HTTPS URL without whitespace`);
    return;
  }
  if (/%(?![0-9a-fA-F]{2})/.test(value)) {
    errors.push(`${field} contains invalid percent encoding`);
    return;
  }
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      errors.push(`${field} must be a valid HTTPS URL without credentials`);
    }
  } catch {
    errors.push(`${field} must be a valid HTTPS URL`);
  }
}

export function validateTemplateSourceUrl(sourceUrl: string): string[] {
  const errors: string[] = [];
  validateHttpsUrl(errors, sourceUrl, "sourceUrl", 2048);
  return errors;
}

export function validateCommunityTemplate(
  template: CommunityTemplate,
): string[] {
  const errors: string[] = [];

  if (![1, 2].includes(template.schemaVersion)) {
    errors.push("schemaVersion must be 1 or 2");
  }
  if (!/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(template.id)) {
    errors.push("id must be 3-64 lowercase alphanumeric or hyphen characters");
  }
  validateRequiredString(errors, template.name, "name", 200);
  validateRequiredString(errors, template.version, "version", 100);
  validateRequiredString(errors, template.publisher, "publisher", 200);
  validateRequiredString(errors, template.description, "description", 2000);
  if (template.notes !== undefined && template.notes.length > 4000) {
    errors.push("notes must be at most 4000 characters");
  }
  if (template.platforms.length === 0) {
    errors.push("platforms must contain at least one configuration");
  }

  const seenPlatforms = new Set<string>();
  for (const [index, platform] of template.platforms.entries()) {
    const path = `platforms[${index}]`;
    const hostPlatform = platform.hostPlatform ?? platform.platform;
    const key = `${platform.platform}\0${hostPlatform}`;
    if (seenPlatforms.has(key)) {
      errors.push(
        `${path} duplicates target ${platform.platform} on host ${hostPlatform}`,
      );
    }
    seenPlatforms.add(key);
    errors.push(...validatePlatformConfig(platform, path));

    if (template.schemaVersion === 1 && platform.packageFormat) {
      errors.push(`${path}.packageFormat requires schemaVersion 2`);
    }
    const installCommand = platform.installCommand ?? "";
    if (!platform.packageFormat && installCommand) {
      if (/[\r\n]/.test(installCommand)) {
        errors.push(`${path}.installCommand must not contain newlines`);
      }
      const placeholderCount = installCommand.split("{file}").length - 1;
      if (placeholderCount !== 1) {
        errors.push(`${path}.installCommand must contain {file} exactly once`);
      }
    }
    validateRequiredString(
      errors,
      platform.detectionValue,
      `${path}.detectionValue`,
      2000,
    );

    if (
      platform.size !== undefined &&
      (!Number.isSafeInteger(platform.size) || platform.size < 1)
    ) {
      errors.push(`${path}.size must be a positive safe integer`);
    }
    if (
      !platform.packageFormat &&
      platform.sha256 !== undefined &&
      !/^[a-fA-F0-9]{64}$/.test(platform.sha256)
    ) {
      errors.push(`${path}.sha256 must contain exactly 64 hex characters`);
    }
    if (platform.objectId !== undefined && platform.objectId.length === 0) {
      errors.push(`${path}.objectId must not be empty`);
    }
    if (platform.downloadUrl !== undefined) {
      validateHttpsUrl(errors, platform.downloadUrl, `${path}.downloadUrl`);
    }

    const hasObjectId = Object.hasOwn(platform, "objectId");
    const hasDownloadUrl = Object.hasOwn(platform, "downloadUrl");
    switch (platform.sourceType) {
      case "url":
        if (!hasDownloadUrl) {
          errors.push(`${path}.downloadUrl is required for URL sources`);
        }
        if (hasObjectId) {
          errors.push(`${path}.objectId must be omitted for URL sources`);
        }
        break;
      case "server":
        if (!hasObjectId) {
          errors.push(`${path}.objectId is required for server sources`);
        }
        if (hasDownloadUrl) {
          errors.push(`${path}.downloadUrl must be omitted for server sources`);
        }
        break;
      case "manual":
        if (hasObjectId || hasDownloadUrl) {
          errors.push(
            `${path} must omit objectId and downloadUrl for manual sources`,
          );
        }
        break;
    }

    if (platform.installMode === "proton-prefix" && hostPlatform !== "linux") {
      errors.push(`${path}.installMode proton-prefix requires a Linux host`);
    }
    if (platform.detectionType === "registry" && hostPlatform !== "windows") {
      errors.push(`${path}.detectionType registry requires a Windows host`);
    }
    if (platform.detectionType === "proton-file" && hostPlatform !== "linux") {
      errors.push(`${path}.detectionType proton-file requires a Linux host`);
    }
  }

  return errors;
}

export function validateTemplateImport(
  template: CommunityTemplate,
  sourceUrl: string,
): string[] {
  return [
    ...validateTemplateSourceUrl(sourceUrl),
    ...validateCommunityTemplate(template),
  ];
}

export function mapCommunityTemplate(
  template: CommunityTemplate,
  sourceUrl: string,
) {
  return {
    name: template.name,
    description: template.description,
    notes: template.notes ?? "",
    version: template.version,
    publisher: template.publisher,
    category: template.category,
    templateId: template.id,
    templateVersion: template.schemaVersion.toString(),
    templateUrl: sourceUrl,
    platforms: template.platforms.map(mapPlatformConfig),
  };
}
