import {
  getRealtimeBus,
  RealtimeChannel,
  type SystemDataEvent,
} from "../realtime";
import { logger } from "~/server/internal/logging";
import type { SystemData } from "./index";

type ListenerMap = Map<
  string,
  Map<string, { callback: (systemData: SystemData) => void }>
>;

/**
 * Subscribes to system data from other instances via the RealtimeBus.
 * Returns an unsubscribe function.
 */
export function subscribeToRealtimeSystemData(
  listeners: ListenerMap,
): () => void {
  try {
    const bus = getRealtimeBus();
    return bus.subscribe(RealtimeChannel.SystemData, (event) => {
      if (event.type !== RealtimeChannel.SystemData) return;
      dispatchRemoteSystemData(event, listeners);
    });
  } catch {
    // RealtimeBus not available (e.g., DATABASE_URL not set)
    // Fall back to single-instance mode
    return () => {};
  }
}

/**
 * Dispatch system data received from another instance to all local listeners.
 */
function dispatchRemoteSystemData(
  event: SystemDataEvent,
  listeners: ListenerMap,
) {
  const systemData = event.data as SystemData;

  for (const [, map] of listeners.entries()) {
    for (const [, { callback }] of map.entries()) {
      try {
        callback(systemData);
      } catch (err) {
        logger.warn({ err }, "Failed to dispatch remote system data");
      }
    }
  }
}

/**
 * Publish system data to all instances via the RealtimeBus.
 */
export function publishSystemData(data: SystemData) {
  try {
    const bus = getRealtimeBus();
    if (!bus.isConnected) return;

    bus
      .publish({
        type: RealtimeChannel.SystemData,
        userId: "system",
        data,
      })
      .catch((err) => {
        logger.warn({ err }, "Failed to publish system data");
      });
  } catch {
    // RealtimeBus not available
  }
}
