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

  const slug = getRouterParam(h3, "gameid");
  if (!slug)
    throw createError({
      statusCode: 400,
      statusMessage: "No gameid in route params",
    });

  const manifest = await saveScriptsManager.getLudusaviManifest(slug);
  if (!manifest)
    throw createError({
      statusCode: 404,
      statusMessage: "Ludusavi manifest not found",
    });

  return manifest;
});
