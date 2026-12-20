import { ps3netsrvManager } from "../internal/ps3netsrv";

export default defineNitroPlugin(async (nitro) => {
  await ps3netsrvManager.applySettings();

  nitro.hooks.hookOnce("close", async () => {
    await ps3netsrvManager.stop();
  });
});
