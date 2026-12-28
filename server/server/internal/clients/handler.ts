import { randomUUID } from "node:crypto";
import prisma from "../db/database";
import type { Platform } from "~/prisma/client/enums";
import { useCertificateAuthority } from "~/server/plugins/ca";
import type {
  CapabilityConfiguration,
  InternalClientCapability,
} from "./capabilities";
import capabilityManager from "./capabilities";
import type { PeerImpl } from "../tasks";
import userStatsManager from "~/server/internal/userstats";
import { subscribeToRealtimeAuth, publishAuthToken } from "./realtime";
import { logger } from "~/server/internal/logging";

export enum AuthMode {
  Callback = "callback",
  Code = "code",
}

export interface ClientMetadata {
  name: string;
  platform: Platform;
  capabilities: Partial<CapabilityConfiguration>;
  mode: AuthMode;
}

export interface ClientAuthEntry {
  data: ClientMetadata;
  userId?: string;
  authToken?: string;
  peer?: PeerImpl;
  peerConnected: boolean;
}

const AUTH_TIMEOUT_MS = 1000 * 60 * 10; // 10 minutes

export class ClientHandler {
  // Local peer connections (instance-local, not shared across instances)
  private peerMap = new Map<string, PeerImpl>();
  // Local timeout handles for peer cleanup
  private timeoutMap = new Map<string, NodeJS.Timeout>();

  constructor() {
    // Subscribe to cross-instance auth token events
    subscribeToRealtimeAuth(this.peerMap);
  }

  async initiate(metadata: ClientMetadata) {
    const clientId = randomUUID();
    const expiresAt = new Date(Date.now() + AUTH_TIMEOUT_MS);

    const code =
      metadata.mode === AuthMode.Code
        ? randomUUID()
            .replaceAll(/-/g, "")
            .slice(0, 7)
            .toUpperCase()
        : undefined;

    await prisma.clientAuthRequest.create({
      data: {
        id: clientId,
        code,
        mode: metadata.mode,
        data: metadata as object,
        expiresAt,
      },
    });

    // Local timeout to close the peer connection if not authorized in time
    const timeout = setTimeout(() => {
      this.cleanupLocal(clientId);
    }, AUTH_TIMEOUT_MS);
    this.timeoutMap.set(clientId, timeout);

    if (code) return code;
    return `/client/authorize/${clientId}`;
  }

  async connectCodeListener(code: string, peer: PeerImpl): Promise<string> {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        code,
        expiresAt: { gt: new Date() },
      },
    });

    if (!entry)
      throw createError({
        statusCode: 403,
        statusMessage: "Invalid or unknown code.",
      });

    if (entry.peerConnected)
      throw createError({
        statusCode: 400,
        statusMessage: "Pre-existing listener for this code.",
      });

    this.peerMap.set(entry.id, peer);

    await prisma.clientAuthRequest.updateMany({
      where: { id: entry.id },
      data: { peerConnected: true },
    });

    return entry.id;
  }

  async disconnectCodeListener(clientId: string) {
    this.peerMap.delete(clientId);
    await prisma.clientAuthRequest.updateMany({
      where: {
        id: clientId,
        expiresAt: { gt: new Date() },
      },
      data: { peerConnected: false },
    });
  }

  async fetchClientIdByCode(code: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        code,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    return entry?.id;
  }

  async fetchClientMetadata(clientId: string) {
    return (await this.fetchClient(clientId))?.data;
  }

  async fetchClient(clientId: string): Promise<ClientAuthEntry | undefined> {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        id: clientId,
        expiresAt: { gt: new Date() },
      },
    });

    if (!entry) return undefined;

    return {
      data: entry.data as unknown as ClientMetadata,
      userId: entry.userId ?? undefined,
      authToken: entry.authToken ?? undefined,
      peer: this.peerMap.get(clientId),
      peerConnected: entry.peerConnected,
    };
  }

  async attachUserId(clientId: string, userId: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        id: clientId,
        expiresAt: { gt: new Date() },
      },
    });
    if (!entry) throw new Error("Invalid clientId for attaching userId");

    await prisma.clientAuthRequest.updateMany({
      where: { id: clientId },
      data: { userId },
    });
  }

  async generateAuthToken(clientId: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        id: clientId,
        expiresAt: { gt: new Date() },
      },
    });
    if (!entry) throw new Error("Invalid clientId to generate token");

    const token = randomUUID();

    await prisma.clientAuthRequest.updateMany({
      where: { id: clientId },
      data: { authToken: token },
    });

    return token;
  }

  async sendAuthToken(clientId: string, token: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        id: clientId,
        expiresAt: { gt: new Date() },
      },
    });
    if (!entry)
      throw createError({
        statusCode: 500,
        statusMessage: "Corrupted code, please restart the process.",
      });

    if (!entry.peerConnected)
      throw createError({
        statusCode: 400,
        statusMessage: "Client has not connected yet. Please try again later.",
      });

    // Try local peer first
    const localPeer = this.peerMap.get(clientId);
    if (localPeer) {
      localPeer.send(
        JSON.stringify({ type: "token", value: `${clientId}/${token}` }),
      );
      return;
    }

    // Peer is on a different instance — publish via RealtimeBus
    publishAuthToken(clientId, token);
  }

  async fetchClientMetadataByToken(token: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        authToken: token,
        expiresAt: { gt: new Date() },
      },
    });
    if (!entry) return undefined;
    return {
      id: entry.id,
      data: entry.data as unknown as ClientMetadata,
      userId: entry.userId ?? undefined,
      authToken: entry.authToken ?? undefined,
    };
  }

  async finialiseClient(id: string) {
    const entry = await prisma.clientAuthRequest.findFirst({
      where: {
        id,
        expiresAt: { gt: new Date() },
      },
    });
    if (!entry) throw new Error("Invalid client ID");
    if (!entry.userId) throw new Error("Un-authorized client ID");

    const metadata = entry.data as unknown as ClientMetadata;

    const client = await prisma.client.create({
      data: {
        id: id,
        userId: entry.userId,

        capabilities: [],

        name: metadata.name,
        platform: metadata.platform,
        lastConnected: new Date(),
      },
    });
    await userStatsManager.cacheUserSessions();

    for (const [capability, configuration] of Object.entries(
      metadata.capabilities,
    )) {
      await capabilityManager.upsertClientCapability(
        capability as InternalClientCapability,
        configuration,
        client.id,
      );
    }

    await prisma.clientAuthRequest.deleteMany({
      where: { id },
    });

    this.cleanupLocal(id);

    return client;
  }

  async removeClient(id: string) {
    const client = await prisma.client.findUnique({ where: { id } });
    if (!client) return false;
    const ca = useCertificateAuthority();
    await ca.blacklistClient(id);

    // eslint-disable-next-line drop/no-prisma-delete
    await prisma.client.delete({
      where: {
        id,
      },
    });
    await userStatsManager.cacheUserStats();
    return true;
  }

  private cleanupLocal(clientId: string) {
    const timeout = this.timeoutMap.get(clientId);
    if (timeout) {
      clearTimeout(timeout);
      this.timeoutMap.delete(clientId);
    }

    const peer = this.peerMap.get(clientId);
    if (peer) {
      try {
        peer.send(
          JSON.stringify({ type: "error", value: "Request timed out." }),
        );
        peer.close();
      } catch (err) {
        logger.warn({ err, clientId }, "Failed to close peer on cleanup");
      }
      this.peerMap.delete(clientId);
    }
  }
}

export const clientHandler = new ClientHandler();
export default clientHandler;
