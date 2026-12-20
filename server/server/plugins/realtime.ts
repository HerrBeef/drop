import { initRealtimeBus } from "../internal/realtime/bus";
import { logger } from "~/server/internal/logging";

export default defineNitroPlugin(async () => {
  try {
    initRealtimeBus();
    logger.info("RealtimeBus initialized for cross-instance events");
  } catch (err) {
    logger.warn(
      { err },
      "RealtimeBus not initialized (DATABASE_URL may be missing)",
    );
  }
});
