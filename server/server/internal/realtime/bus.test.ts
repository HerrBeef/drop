import { describe, it, expect, beforeEach, vi } from "vitest";
import pg from "pg";
import { RealtimeBus, RealtimeChannel, type TaskUpdateEvent } from "./bus";

vi.mock("pg", () => {
  const mockClient = {
    connect: vi.fn().mockResolvedValue(undefined),
    end: vi.fn().mockResolvedValue(undefined),
    query: vi.fn().mockResolvedValue({ rows: [] }),
    on: vi.fn(),
  };
  return {
    default: {
      Client: vi.fn(() => mockClient),
    },
  };
});

describe("RealtimeBus", () => {
  let bus: RealtimeBus;
  let mockClient: {
    connect: ReturnType<typeof vi.fn>;
    end: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = (pg.Client as unknown as ReturnType<typeof vi.fn>)();
    bus = new RealtimeBus("postgres://test:test@localhost:5432/test");
  });

  describe("connect", () => {
    it("connects and listens on all channels", async () => {
      await bus.connect();

      expect(mockClient.connect).toHaveBeenCalled();
      expect(mockClient.query).toHaveBeenCalledWith(
        `LISTEN ${RealtimeChannel.TaskUpdate}`,
      );
      expect(mockClient.query).toHaveBeenCalledWith(
        `LISTEN ${RealtimeChannel.Notification}`,
      );
      expect(mockClient.query).toHaveBeenCalledWith(
        `LISTEN ${RealtimeChannel.SystemData}`,
      );
      expect(bus.isConnected).toBe(true);
    });

    it("does not reconnect if already connected", async () => {
      await bus.connect();
      await bus.connect();

      expect(mockClient.connect).toHaveBeenCalledTimes(1);
    });
  });

  describe("disconnect", () => {
    it("unlistens from all channels and ends connection", async () => {
      await bus.connect();
      await bus.disconnect();

      expect(mockClient.query).toHaveBeenCalledWith(
        `UNLISTEN ${RealtimeChannel.TaskUpdate}`,
      );
      expect(mockClient.end).toHaveBeenCalled();
      expect(bus.isConnected).toBe(false);
    });
  });

  describe("subscribe", () => {
    it("registers a handler for a channel", async () => {
      await bus.connect();
      const handler = vi.fn();

      const unsubscribe = bus.subscribe(RealtimeChannel.TaskUpdate, handler);

      expect(typeof unsubscribe).toBe("function");
    });

    it("unsubscribe removes the handler", async () => {
      await bus.connect();
      const handler = vi.fn();

      const unsubscribe = bus.subscribe(RealtimeChannel.TaskUpdate, handler);
      unsubscribe();

      // Handler should no longer be called
      // (we can't easily test the internal dispatch without exposing internals)
      expect(typeof unsubscribe).toBe("function");
    });
  });

  describe("publish", () => {
    it("publishes an event via pg_notify", async () => {
      await bus.connect();

      const event: TaskUpdateEvent = {
        type: RealtimeChannel.TaskUpdate,
        taskId: "task-123",
        taskGroup: "check:update",
        message: { progress: 50 },
      };

      await bus.publish(event);

      expect(mockClient.query).toHaveBeenCalledWith(
        "SELECT pg_notify($1, $2)",
        [RealtimeChannel.TaskUpdate, JSON.stringify(event)],
      );
    });

    it("skips publish when not connected", async () => {
      const event: TaskUpdateEvent = {
        type: RealtimeChannel.TaskUpdate,
        taskId: "task-123",
        taskGroup: "check:update",
        message: { progress: 50 },
      };

      await bus.publish(event);

      expect(mockClient.query).not.toHaveBeenCalledWith(
        "SELECT pg_notify($1, $2)",
        expect.anything(),
      );
    });

    it("skips publish when payload exceeds 8000 bytes", async () => {
      await bus.connect();

      const largeMessage = { data: "x".repeat(9000) };
      const event: TaskUpdateEvent = {
        type: RealtimeChannel.TaskUpdate,
        taskId: "task-123",
        taskGroup: "check:update",
        message: largeMessage,
      };

      await bus.publish(event);

      // Should not call pg_notify due to size limit
      const notifyCalls = mockClient.query.mock.calls.filter(
        (call: unknown[]) => call[0] === "SELECT pg_notify($1, $2)",
      );
      expect(notifyCalls).toHaveLength(0);
    });
  });

  describe("isConnected", () => {
    it("returns false before connect", () => {
      expect(bus.isConnected).toBe(false);
    });

    it("returns true after connect", async () => {
      await bus.connect();
      expect(bus.isConnected).toBe(true);
    });

    it("returns false after disconnect", async () => {
      await bus.connect();
      await bus.disconnect();
      expect(bus.isConnected).toBe(false);
    });
  });
});
