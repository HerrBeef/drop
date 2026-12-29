import { beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeChannel } from "../realtime";
import type { TaskUpdateEvent } from "../realtime";
import { publishTaskUpdate, subscribeToRealtimeUpdates } from "./realtime";
import type { PeerImpl, TaskMessage } from "./types";

const mocks = vi.hoisted(() => ({
  getRealtimeBus: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("../realtime", () => ({
  RealtimeChannel: { TaskUpdate: "drop_task_update" },
  getRealtimeBus: mocks.getRealtimeBus,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

function makeMessage(): TaskMessage {
  return {
    id: "task-1",
    name: "Import game",
    success: false,
    progress: 50,
    error: undefined,
    log: [],
    actions: [],
  };
}

function makeEvent(): TaskUpdateEvent {
  return {
    type: RealtimeChannel.TaskUpdate,
    taskId: "task-1",
    taskGroup: "import:game",
    message: makeMessage(),
  };
}

describe("task realtime updates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRealtimeBus.mockReturnValue({
      subscribe: mocks.subscribe,
      publish: mocks.publish,
      isConnected: true,
    });
    mocks.subscribe.mockReturnValue(vi.fn());
    mocks.publish.mockResolvedValue(undefined);
  });

  it("subscribes and forwards remote updates to local clients", () => {
    const taskClients = new Map([["task-1", new Set(["client-1"])]]);
    const peer = { send: vi.fn(), close: vi.fn() };
    const clientRegistry = new Map([["client-1", peer]]);

    subscribeToRealtimeUpdates(taskClients, clientRegistry);

    expect(mocks.subscribe).toHaveBeenCalledWith(
      RealtimeChannel.TaskUpdate,
      expect.any(Function),
    );
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: TaskUpdateEvent,
    ) => void;
    listener(makeEvent());

    expect(peer.send).toHaveBeenCalledWith(JSON.stringify(makeMessage()));
  });

  it("ignores events for other channels and unknown tasks", () => {
    const taskClients = new Map<string, Set<string>>();
    const clientRegistry = new Map<string, PeerImpl>();
    subscribeToRealtimeUpdates(taskClients, clientRegistry);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: TaskUpdateEvent,
    ) => void;

    listener({
      ...makeEvent(),
      type: "drop_notification",
    } as unknown as TaskUpdateEvent);
    listener(makeEvent());

    expect(mocks.subscribe).toHaveBeenCalledTimes(1);
  });

  it("removes missing clients and empty task registrations", () => {
    const taskClients = new Map([["task-1", new Set(["missing"])]]);
    const clientRegistry = new Map<string, PeerImpl>();
    subscribeToRealtimeUpdates(taskClients, clientRegistry);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: TaskUpdateEvent,
    ) => void;

    listener(makeEvent());

    expect(taskClients.has("task-1")).toBe(false);
  });

  it("removes clients whose send operation fails", () => {
    const taskClients = new Map([["task-1", new Set(["client-1"])]]);
    const peer = {
      send: vi.fn(() => {
        throw new Error("socket closed");
      }),
      close: vi.fn(),
    };
    const clientRegistry = new Map([["client-1", peer]]);
    subscribeToRealtimeUpdates(taskClients, clientRegistry);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: TaskUpdateEvent,
    ) => void;

    listener(makeEvent());

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: expect.any(Error), clientId: "client-1" },
      "Failed to send remote task update",
    );
    expect(taskClients.has("task-1")).toBe(false);
  });

  it("returns a no-op subscription when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    const unsubscribe = subscribeToRealtimeUpdates(new Map(), new Map());

    expect(unsubscribe).toBeTypeOf("function");
    expect(unsubscribe).not.toThrow();
  });

  it("publishes updates when the bus is connected", () => {
    publishTaskUpdate("task-1", "import:game", makeMessage());

    expect(mocks.publish).toHaveBeenCalledWith({
      type: RealtimeChannel.TaskUpdate,
      taskId: "task-1",
      taskGroup: "import:game",
      message: makeMessage(),
    });
  });

  it("does not publish while disconnected", () => {
    mocks.getRealtimeBus.mockReturnValue({
      publish: mocks.publish,
      isConnected: false,
    });

    publishTaskUpdate("task-1", "import:game", makeMessage());

    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("logs asynchronous publish failures", async () => {
    const error = new Error("publish failed");
    mocks.publish.mockRejectedValue(error);

    publishTaskUpdate("task-1", "import:game", makeMessage());
    await Promise.resolve();

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, taskId: "task-1" },
      "Failed to publish task update",
    );
  });

  it("ignores publish failures when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(() =>
      publishTaskUpdate("task-1", "import:game", makeMessage()),
    ).not.toThrow();
  });
});
