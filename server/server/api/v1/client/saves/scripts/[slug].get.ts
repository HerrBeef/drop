import { ClientCapabilities } from "~/prisma/client/enums";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import saveScriptsManager from "~/server/internal/saveScripts";

export default defineClientEventHandler(async (h3, { fetchClient }) => {
  const client = await fetchClient();
  if (!client.capabilities.includes(ClientCapabilities.CloudSaves))
    throw createError({
      statusCode: 403,
      statusMessage: "Capability not allowed.",
    });

  const slug = getRouterParam(h3, "slug");
  if (!slug)
    throw createError({
      statusCode: 400,
      statusMessage: "No slug in route params",
    });

  const script = await saveScriptsManager.getScript(slug);
  if (!script)
    throw createError({
      statusCode: 404,
      statusMessage: "Script not found",
    });

  return script;
});
