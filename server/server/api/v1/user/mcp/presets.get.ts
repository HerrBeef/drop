import { APITokenMode } from "~/prisma/client/enums";
import aclManager from "~/server/internal/acls";
import { MCP_TOKEN_PRESETS } from "~/server/internal/mcp/token";

export default defineEventHandler(async (h3) => {
  const userId = await aclManager.getUserIdACL(h3, []);
  if (!userId) throw createError({ statusCode: 403 });

  return Object.entries(MCP_TOKEN_PRESETS)
    .filter(([, preset]) => preset.mode === APITokenMode.User)
    .map(([name, preset]) => ({
      name,
      description: preset.description,
      mode: preset.mode,
      acls: preset.acls,
    }));
});
