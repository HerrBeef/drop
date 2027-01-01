import { type } from "arktype";
import { APITokenMode } from "~/prisma/client/enums";
import { readDropValidatedBody, throwingArktype } from "~/server/arktype";
import aclManager from "~/server/internal/acls";
import auditHandler from "~/server/internal/audit";
import { AuditEvent } from "~/server/internal/audit/events";
import {
  createMcpToken,
  MCP_TOKEN_PRESETS,
  type McpTokenPresetName,
} from "~/server/internal/mcp/token";

const CreateMcpToken = type({
  name: "string",
  preset: "string",
  expiresAt: "string.date.iso.parse",
}).configure(throwingArktype);

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, []);
  if (!userId) throw createError({ statusCode: 403 });

  const body = await readDropValidatedBody(h3, CreateMcpToken);

  const presetName = body.preset as McpTokenPresetName;
  if (!(presetName in MCP_TOKEN_PRESETS)) {
    throw createError({
      statusCode: 400,
      statusMessage: `Unknown preset: ${body.preset}`,
    });
  }

  const preset = MCP_TOKEN_PRESETS[presetName];
  if (preset.mode !== APITokenMode.User) {
    throw createError({
      statusCode: 400,
      statusMessage: "User endpoint only creates User-mode MCP tokens",
    });
  }

  const result = await createMcpToken({
    name: body.name,
    preset: presetName,
    expiresAt: body.expiresAt,
    userId,
  });

  auditHandler.logFromRequest(h3, AuditEvent.McpTokenCreate, {
    description: `MCP token "${body.name}" created with preset "${presetName}".`,
    metadata: { tokenId: result.id, preset: presetName },
  });

  return {
    id: result.id,
    token: result.rawToken,
    expiresAt: result.expiresAt,
  };
});
