import { ClientCapabilities } from "~/prisma/client/enums";
import { defineClientEventHandler } from "~/server/internal/clients/event-handler";
import saveScriptsManager from "~/server/internal/saveScripts";

export default defineClientEventHandler(async (_h3, { fetchClient }) => {
  const client = await fetchClient();
  if (!client.capabilities.includes(ClientCapabilities.CloudSaves))
    throw createError({
      statusCode: 403,
      statusMessage: "Capability not allowed.",
    });

  const manifests = await saveScriptsManager.listLudusaviManifests();
  return manifests;
});
