import aclManager from "~/server/internal/acls";
import { configurationService } from "~/server/internal/services/configuration";
import type { Settings } from "~/server/internal/utils/types";

export default defineEventHandler(async (h3): Promise<Settings> => {
  const allowed = await aclManager.getUserACL(h3, ["settings:read"]);
  if (!allowed) throw createError({ statusCode: 403 });

  return configurationService.getSettings();
});
