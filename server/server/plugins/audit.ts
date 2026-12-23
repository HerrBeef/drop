import auditHandler from "../internal/audit";

export default defineNitroPlugin(async (nitro) => {
  nitro.hooks.hookOnce("close", async () => {
    await auditHandler.close();
  });
});
