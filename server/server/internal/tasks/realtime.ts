import {
  getRealtimeBus,
  RealtimeChannel,
  type TaskUpdateEvent,
} from "../realtime";
import { logger } from "~/server/internal/logging";
import type { PeerImpl, TaskMessage } from "./types";

/**
 * Subscribes to task updates from other instances via the RealtimeBus.
 * Returns an unsubscribe function.
 *
 * @param taskClients - Map of task ID to set of client IDs watching it
 * @param clientRegistry - Map of client ID to peer connection
 */
export function subscribeToRealtimeUpdates(
  taskClients: Map<string, Set<string>>,
  clientRegistry: Map<string, PeerImpl>,
): () => void {
  try {
    const bus = getRealtimeBus();
    return bus.subscribe(RealtimeChannel.TaskUpdate, (event) => {
      if (event.type !== RealtimeChannel.TaskUpdate) return;
      dispatchRemoteTaskUpdate(event, taskClients, clientRegistry);
    });
  } catch {
    // RealtimeBus not available (e.g., DATABASE_URL not set)
    // Fall back to single-instance mode
    return () => {};
  }
}

/**
 * Dispatch a task update received from another instance to local clients.
 */
function dispatchRemoteTaskUpdate(
  event: TaskUpdateEvent,
  taskClients: Map<string, Set<string>>,
  clientRegistry: Map<string, PeerImpl>,
) {
  const clientIds = taskClients.get(event.taskId);
  if (!clientIds || clientIds.size === 0) return;

  const message = JSON.stringify(event.message);
  for (const clientId of clientIds) {
    const client = clientRegistry.get(clientId);
    if (!client) {
      clientIds.delete(clientId);
      continue;
    }
    try {
      client.send(message);
    } catch (err) {
      logger.warn({ err, clientId }, "Failed to send remote task update");
      clientIds.delete(clientId);
    }
  }

  if (clientIds.size === 0) {
    taskClients.delete(event.taskId);
  }
}

/**
 * Publish a task update to all instances via the RealtimeBus.
 */
export function publishTaskUpdate(
  taskId: string,
  taskGroup: string,
  message: TaskMessage,
) {
  try {
    const bus = getRealtimeBus();
    if (!bus.isConnected) return;

    bus
      .publish({
        type: RealtimeChannel.TaskUpdate,
        taskId,
        taskGroup,
        message,
      })
      .catch((err) => {
        logger.warn({ err, taskId }, "Failed to publish task update");
      });
  } catch {
    // RealtimeBus not available
  }
}
