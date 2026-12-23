import { type } from "arktype";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import prisma from "~/server/internal/db/database";

const CreateRedistributable = type({
  name: "string > 0",
  "description?": "string",
  "version?": "string",
  "publisher?": "string",
  "category?": "string",
  "templateId?": "string",
  "templateVersion?": "string",
  "platforms?": type({
    platform: "'windows' | 'linux' | 'macos'",
    "hostPlatform?": "'windows' | 'linux' | 'macos'",
    sourceType: "'server' | 'url' | 'manual'",
    "objectId?": "string",
    "downloadUrl?": "string",
    "sha256?": "string",
    "size?": "number",
    installCommand: "string > 0",
    "installMode?": "'native' | 'proton-prefix'",
    "detectionType?": "'file' | 'registry' | 'command' | 'proton-file'",
    detectionValue: "string > 0",
  }).array(),
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const allowed = await aclManager.allowSystemACL(h3, ["settings:update"]);
  if (!allowed) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, CreateRedistributable);

  const redistributable = await prisma.redistributable.create({
    data: {
      name: body.name,
      description: body.description ?? "",
      version: body.version ?? "",
      publisher: body.publisher ?? "",
      category: body.category ?? "runtime",
      templateId: body.templateId,
      templateVersion: body.templateVersion,
      platforms: {
        create: (body.platforms ?? []).map((p) => ({
          platform:
            p.platform === "windows"
              ? "Windows"
              : p.platform === "linux"
                ? "Linux"
                : "macOS",
          hostPlatform:
            (p.hostPlatform ?? p.platform) === "windows"
              ? "Windows"
              : (p.hostPlatform ?? p.platform) === "linux"
                ? "Linux"
                : "macOS",
          sourceType:
            p.sourceType === "server"
              ? "Server"
              : p.sourceType === "url"
                ? "Url"
                : "Manual",
          objectId: p.objectId,
          downloadUrl: p.downloadUrl,
          sha256: p.sha256,
          size: p.size,
          installCommand: p.installCommand,
          installMode:
            p.installMode === "proton-prefix" ? "ProtonPrefix" : "Native",
          detectionType:
            p.detectionType === "registry"
              ? "Registry"
              : p.detectionType === "command"
                ? "Command"
                : p.detectionType === "proton-file"
                  ? "ProtonFile"
                  : "File",
          detectionValue: p.detectionValue,
        })),
      },
    },
    include: { platforms: true },
  });

  return redistributable;
});
