import type { FetchError } from "ofetch";
import clientHandler from "~/server/internal/clients/handler";

// Peer ID to client ID (local instance only)
const peerClientMap = new Map<string, string>();

export default defineWebSocketHandler({
  async open(peer) {
    try {
      const h3 = { headers: peer.request?.headers ?? new Headers() };
      const code = h3.headers.get("Authorization");
      if (!code)
        throw createError({
          statusCode: 400,
          statusMessage: "Code required in Authorization header.",
        });
      const clientId = await clientHandler.connectCodeListener(code, peer);
      peerClientMap.set(peer.id, clientId);
    } catch (e) {
      peer.send(
        JSON.stringify({
          type: "error",
          value: (e as FetchError)?.statusMessage,
        }),
      );
      peer.close();
    }
  },
  async close(peer, _details) {
    const clientId = peerClientMap.get(peer.id);
    if (!clientId) return;
    peerClientMap.delete(peer.id);
    await clientHandler.disconnectCodeListener(clientId);
  },
});
