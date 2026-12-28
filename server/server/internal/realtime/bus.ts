import pg from "pg";
import { logger } from "~/server/internal/logging";

/**
 * Event types that can be broadcast across instances.
 * Each event type maps to a PostgreSQL NOTIFY channel.
 */
export enum RealtimeChannel {
  TaskUpdate = "drop_task_update",
  Notification = "drop_notification",
  SystemData = "drop_system_data",
  ClientAuth = "drop_client_auth",
}

export interface TaskUpdateEvent {
  type: RealtimeChannel.TaskUpdate;
  taskId: string;
  taskGroup: string;
  message: unknown;
}

export interface NotificationEvent {
  type: RealtimeChannel.Notification;
  userId: string;
  notification: unknown;
}

export interface SystemDataEvent {
  type: RealtimeChannel.SystemData;
  userId: string;
  data: unknown;
}

export interface ClientAuthTokenEvent {
  type: RealtimeChannel.ClientAuth;
  clientId: string;
  token: string;
}

export type RealtimeEvent =
  | TaskUpdateEvent
  | NotificationEvent
  | SystemDataEvent
  | ClientAuthTokenEvent;

export type RealtimeEventHandler = (event: RealtimeEvent) => void;

/**
 * RealtimeBus provides cross-instance event broadcasting using PostgreSQL
 * LISTEN/NOTIFY. Each server instance maintains its own WebSocket connections
 * but subscribes to events from all instances.
 *
 * This enables horizontal scaling: a task running on instance A can push
 * progress updates to WebSocket clients connected to instance B.
 *
 * Design:
 * - Each instance opens a dedicated pg connection for LISTEN
 * - Events are published via NOTIFY with JSON payloads
 * - Local handlers dispatch events to locally-connected WebSocket clients
 *
 * Limitations:
 * - PostgreSQL NOTIFY payloads are limited to 8000 bytes
 * - Events are fire-and-forget (not persistent)
 * - Requires PostgreSQL 9.0+
 */
export class RealtimeBus {
  private listenerClient: pg.Client | undefined;
  private handlers = new Map<RealtimeChannel, Set<RealtimeEventHandler>>();
  private connected = false;
  private reconnectTimeout: NodeJS.Timeout | undefined;

  constructor(private connectionString: string) {}

  /**
   * Connect to PostgreSQL and start listening on all channels.
   */
  async connect(): Promise<void> {
    if (this.connected) return;

    this.listenerClient = new pg.Client({
      connectionString: this.connectionString,
    });

    this.listenerClient.on("notification", (msg) => {
      this.handleNotification(msg);
    });

    this.listenerClient.on("error", (err) => {
      logger.error({ err }, "RealtimeBus listener error");
      this.connected = false;
      this.scheduleReconnect();
    });

    this.listenerClient.on("end", () => {
      logger.warn("RealtimeBus listener connection ended");
      this.connected = false;
      this.scheduleReconnect();
    });

    try {
      await this.listenerClient.connect();

      for (const channel of Object.values(RealtimeChannel)) {
        await this.listenerClient.query(`LISTEN ${channel}`);
      }

      this.connected = true;
      logger.info("RealtimeBus connected and listening");
    } catch (err) {
      logger.error({ err }, "Failed to connect RealtimeBus");
      this.scheduleReconnect();
      throw err;
    }
  }

  /**
   * Disconnect from PostgreSQL and stop listening.
   */
  async disconnect(): Promise<void> {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = undefined;
    }

    if (this.listenerClient) {
      try {
        for (const channel of Object.values(RealtimeChannel)) {
          await this.listenerClient.query(`UNLISTEN ${channel}`);
        }
        await this.listenerClient.end();
      } catch (err) {
        logger.error({ err }, "Error disconnecting RealtimeBus");
      }
      this.listenerClient = undefined;
    }

    this.connected = false;
  }

  /**
   * Subscribe to events on a specific channel.
   * Returns an unsubscribe function.
   */
  subscribe(
    channel: RealtimeChannel,
    handler: RealtimeEventHandler,
  ): () => void {
    if (!this.handlers.has(channel)) {
      this.handlers.set(channel, new Set());
    }
    this.handlers.get(channel)!.add(handler);

    return () => {
      this.handlers.get(channel)?.delete(handler);
    };
  }

  /**
   * Publish an event to all instances (including this one).
   */
  async publish(event: RealtimeEvent): Promise<void> {
    if (!this.connected || !this.listenerClient) {
      logger.warn(
        { type: event.type },
        "RealtimeBus not connected, skipping publish",
      );
      return;
    }

    try {
      const payload = JSON.stringify(event);
      if (payload.length > 8000) {
        logger.warn(
          { type: event.type, size: payload.length },
          "RealtimeBus event exceeds 8000 byte limit, truncating",
        );
        return;
      }

      await this.listenerClient.query("SELECT pg_notify($1, $2)", [
        event.type,
        payload,
      ]);
    } catch (err) {
      logger.error({ err, type: event.type }, "Failed to publish event");
    }
  }

  private handleNotification(msg: pg.Notification): void {
    if (!msg.channel || !msg.payload) return;

    const channel = msg.channel as RealtimeChannel;
    const handlers = this.handlers.get(channel);
    if (!handlers || handlers.size === 0) return;

    try {
      const event = JSON.parse(msg.payload) as RealtimeEvent;
      for (const handler of handlers) {
        try {
          handler(event);
        } catch (err) {
          logger.error({ err, channel }, "Error in RealtimeBus handler");
        }
      }
    } catch (err) {
      logger.error({ err, channel }, "Failed to parse RealtimeBus event");
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimeout) return;

    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = undefined;
      logger.info("RealtimeBus attempting reconnect...");
      this.connect().catch((err) => {
        logger.error({ err }, "RealtimeBus reconnect failed");
      });
    }, 5000);
  }

  get isConnected(): boolean {
    return this.connected;
  }
}

// Singleton instance
let realtimeBus: RealtimeBus | undefined;

export function getRealtimeBus(): RealtimeBus {
  if (!realtimeBus) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is required for RealtimeBus");
    }
    realtimeBus = new RealtimeBus(connectionString);
  }
  return realtimeBus;
}

export function initRealtimeBus(): RealtimeBus {
  const bus = getRealtimeBus();
  bus.connect().catch((err) => {
    logger.error({ err }, "Failed to initialize RealtimeBus");
  });
  return bus;
}
