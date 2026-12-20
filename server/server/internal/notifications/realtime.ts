import {
  getRealtimeBus,
  RealtimeChannel,
  type NotificationEvent,
} from "../realtime";
import { logger } from "~/server/internal/logging";
import type { NotificationModel } from "~/prisma/client/models";
import type { GlobalACL } from "../acls";

type ListenerMap = Map<
  string,
  Map<
    string,
    { callback: (notification: NotificationModel) => void; acls: GlobalACL[] }
  >
>;

/**
 * Subscribes to notifications from other instances via the RealtimeBus.
 * Returns an unsubscribe function.
 */
export function subscribeToRealtimeNotifications(
  listeners: ListenerMap,
): () => void {
  try {
    const bus = getRealtimeBus();
    return bus.subscribe(RealtimeChannel.Notification, (event) => {
      if (event.type !== RealtimeChannel.Notification) return;
      dispatchRemoteNotification(event, listeners);
    });
  } catch {
    // RealtimeBus not available (e.g., DATABASE_URL not set)
    // Fall back to single-instance mode
    return () => {};
  }
}

/**
 * Dispatch a notification received from another instance to local listeners.
 */
function dispatchRemoteNotification(
  event: NotificationEvent,
  listeners: ListenerMap,
) {
  const notification = event.notification as NotificationModel;
  const userListeners = listeners.get(event.userId);
  if (!userListeners) return;

  for (const [_, listener] of userListeners) {
    const hasSome =
      notification.acls.findIndex(
        (e) => listener.acls.findIndex((v) => v === e) != -1,
      ) != -1;
    if (hasSome) {
      try {
        listener.callback(notification);
      } catch (err) {
        logger.warn({ err }, "Failed to dispatch remote notification");
      }
    }
  }
}

/**
 * Publish a notification to all instances via the RealtimeBus.
 */
export function publishNotification(
  userId: string,
  notification: NotificationModel,
) {
  try {
    const bus = getRealtimeBus();
    if (!bus.isConnected) return;

    bus
      .publish({
        type: RealtimeChannel.Notification,
        userId,
        notification,
      })
      .catch((err) => {
        logger.warn({ err, userId }, "Failed to publish notification");
      });
  } catch {
    // RealtimeBus not available
  }
}
