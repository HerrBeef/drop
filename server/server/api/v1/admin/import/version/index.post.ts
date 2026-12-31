import { type } from "arktype";
import { Platform, PostInstallMode } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import libraryManager from "~/server/internal/library";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";

export const ImportVersion = type({
  id: "string",
  version: type({
    type: "'depot' | 'local'",
    identifier: "string",
    name: "string",
  }),
  displayName: "string?",

  launches: type({
    platform: type.valueOf(Platform),
    name: "string",
    launch: "string",
    umuId: "string?",
    emulatorId: "string?",
    suggestions: "string[]?",
  }).array(),

  setups: type({
    platform: type.valueOf(Platform),
    hostPlatform: type.valueOf(Platform),
    installMode: type.valueOf(PostInstallMode),
    launch: "string",
  }).array(),

  postInstallScripts: type({
    command: "string > 0",
    platform: type.valueOf(Platform),
    hostPlatform: type.valueOf(Platform),
    installMode: type.valueOf(PostInstallMode),
    required: "boolean",
  })
    .array()
    .default(() => []),

  uninstallConfigurations: type({
    command: "string > 0",
    platform: type.valueOf(Platform),
    hostPlatform: type.valueOf(Platform),
    installMode: type.valueOf(PostInstallMode),
  })
    .array()
    .default(() => []),

  onlySetup: "boolean = false",
  delta: "boolean = false",

  requiredContent: type("string")
    .array()
    .default(() => []),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["import:version:new"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, ImportVersion);

  for (const script of body.postInstallScripts) {
    if (
      script.installMode === PostInstallMode.Native &&
      script.platform !== script.hostPlatform
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: "Native post-install scripts require matching platforms",
      });
    }
    if (
      script.installMode === PostInstallMode.ProtonPrefix &&
      (script.platform !== Platform.Windows ||
        script.hostPlatform !== Platform.Linux)
    ) {
      throw createError({
        statusCode: 400,
        statusMessage:
          "ProtonPrefix post-install scripts require a Windows target on Linux",
      });
    }
  }

  for (const setup of body.setups) {
    if (
      setup.installMode === PostInstallMode.Native &&
      setup.platform !== setup.hostPlatform
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: "Native setup installers require matching platforms",
      });
    }
    if (
      setup.installMode === PostInstallMode.ProtonPrefix &&
      (setup.platform !== Platform.Windows ||
        setup.hostPlatform !== Platform.Linux)
    ) {
      throw createError({
        statusCode: 400,
        statusMessage:
          "ProtonPrefix setup installers require a Windows target on Linux",
      });
    }
    if (
      setup.installMode === PostInstallMode.Apk &&
      (setup.platform !== Platform.Android ||
        setup.hostPlatform !== Platform.Android)
    ) {
      throw createError({
        statusCode: 400,
        statusMessage:
          "Apk setup installers require an Android target and host",
      });
    }
  }

  const uninstallPlatforms = new Set<Platform>();
  for (const configuration of body.uninstallConfigurations) {
    if (uninstallPlatforms.has(configuration.platform)) {
      throw createError({
        statusCode: 400,
        statusMessage:
          "Only one uninstaller is allowed per version and target platform",
      });
    }
    uninstallPlatforms.add(configuration.platform);
    if (
      configuration.installMode === PostInstallMode.Native &&
      configuration.platform !== configuration.hostPlatform
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: "Native uninstallation requires matching platforms",
      });
    }
    if (
      configuration.installMode === PostInstallMode.ProtonPrefix &&
      (configuration.platform !== Platform.Windows ||
        configuration.hostPlatform !== Platform.Linux)
    ) {
      throw createError({
        statusCode: 400,
        statusMessage:
          "ProtonPrefix uninstallation requires a Windows target on Linux",
      });
    }
  }

  const taskId = await libraryManager.importVersion(
    body.id,
    body.version,
    body,
  );
  if (!taskId)
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid options for import",
    });

  auditHandler.logFromRequest(h3, AuditEvent.AdminGameVersionImported, {
    description: `Game version "${body.version.name}" successfully imported.`,
    metadata: {
      gameId: body.id,
      versionName: body.version.name,
      taskId,
    },
  });

  return { taskId: taskId };
});
