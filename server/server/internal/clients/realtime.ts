import {
  getRealtimeBus,
  RealtimeChannel,
  type ClientAuthTokenEvent,
} from "../realtime";
import { logger } from "~/server/internal/logging";
import type { PeerImpl } from "../tasks";

type PeerMap = Map<string, PeerImpl>;

/**
 * Subscribes to client auth token events from other instances via the RealtimeBus.
 * When a token is published for a client whose peer is connected locally,
 * the token is sent to that peer.
 *
 * @param peerMap - Map of client ID to local peer connection
 * @returns Unsubscribe function
 */
export function subscribeToRealtimeAuth(peerMap: PeerMap): () => void {
  try {
    const bus = getRealtimeBus();
    return bus.subscribe(RealtimeChannel.ClientAuth, (event) => {
      if (event.type !== RealtimeChannel.ClientAuth) return;
      dispatchRemoteAuthToken(event, peerMap);
    });
  } catch {
    // RealtimeBus not available (e.g., DATABASE_URL not set)
    // Fall back to single-instance mode
    return () => {};
  }
}

/**
 * Dispatch an auth token received from another instance to the local peer.
 */
function dispatchRemoteAuthToken(
  event: ClientAuthTokenEvent,
  peerMap: PeerMap,
) {
  const peer = peerMap.get(event.clientId);
  if (!peer) return;

  try {
    peer.send(
      JSON.stringify({
        type: "token",
        value: `${event.clientId}/${event.token}`,
      }),
    );
  } catch (err) {
    logger.warn(
      { err, clientId: event.clientId },
      "Failed to send remote auth token",
    );
    peerMap.delete(event.clientId);
  }
}

/**
 * Publish an auth token to all instances via the RealtimeBus.
 * The instance holding the peer connection will deliver it.
 */
export function publishAuthToken(clientId: string, token: string) {
  try {
    const bus = getRealtimeBus();
    if (!bus.isConnected) return;

    bus
      .publish({
        type: RealtimeChannel.ClientAuth,
        clientId,
        token,
      })
      .catch((err) => {
        logger.warn({ err, clientId }, "Failed to publish auth token");
      });
  } catch {
    // RealtimeBus not available
  }
}
