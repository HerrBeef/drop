import { beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeChannel } from "../realtime";
import type { SystemDataEvent } from "../realtime";
import { publishSystemData, subscribeToRealtimeSystemData } from "./realtime";
import type { SystemData } from "./index";

const mocks = vi.hoisted(() => ({
  getRealtimeBus: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("../realtime", () => ({
  RealtimeChannel: { SystemData: "drop_system_data" },
  getRealtimeBus: mocks.getRealtimeBus,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

const data: SystemData = {
  totalRam: 1000,
  freeRam: 500,
  cpuLoad: 25,
  cpuCores: 4,
};

function makeEvent(): SystemDataEvent {
  return {
    type: RealtimeChannel.SystemData,
    userId: "system",
    data,
  };
}

describe("system data realtime", () => {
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

  it("subscribes and dispatches remote data to every listener", () => {
    const first = vi.fn();
    const second = vi.fn();
    const listeners = new Map([
      ["one", new Map([["a", { callback: first }]])],
      ["two", new Map([["b", { callback: second }]])],
    ]);

    subscribeToRealtimeSystemData(listeners);

    expect(mocks.subscribe).toHaveBeenCalledWith(
      RealtimeChannel.SystemData,
      expect.any(Function),
    );
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: SystemDataEvent,
    ) => void;
    listener(makeEvent());
    expect(first).toHaveBeenCalledWith(data);
    expect(second).toHaveBeenCalledWith(data);
  });

  it("ignores events from other channels", () => {
    const callback = vi.fn();
    const listeners = new Map([["one", new Map([["a", { callback }]])]]);
    subscribeToRealtimeSystemData(listeners);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: SystemDataEvent,
    ) => void;

    listener({
      ...makeEvent(),
      type: "drop_notification",
    } as unknown as SystemDataEvent);

    expect(callback).not.toHaveBeenCalled();
  });

  it("isolates listener failures and continues dispatching", () => {
    const error = new Error("listener failed");
    const first = vi.fn(() => {
      throw error;
    });
    const second = vi.fn();
    const listeners = new Map([
      [
        "one",
        new Map([
          ["a", { callback: first }],
          ["b", { callback: second }],
        ]),
      ],
    ]);
    subscribeToRealtimeSystemData(listeners);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: SystemDataEvent,
    ) => void;

    listener(makeEvent());

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error },
      "Failed to dispatch remote system data",
    );
    expect(second).toHaveBeenCalledWith(data);
  });

  it("returns a no-op subscription when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    const unsubscribe = subscribeToRealtimeSystemData(new Map());

    expect(unsubscribe).not.toThrow();
  });

  it("publishes system data while connected", () => {
    publishSystemData(data);

    expect(mocks.publish).toHaveBeenCalledWith({
      type: RealtimeChannel.SystemData,
      userId: "system",
      data,
    });
  });

  it("does not publish while disconnected", () => {
    mocks.getRealtimeBus.mockReturnValue({
      publish: mocks.publish,
      isConnected: false,
    });

    publishSystemData(data);

    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("logs asynchronous publish failures", async () => {
    const error = new Error("publish failed");
    mocks.publish.mockRejectedValue(error);

    publishSystemData(data);
    await Promise.resolve();

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error },
      "Failed to publish system data",
    );
  });

  it("ignores publish failures when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(() => publishSystemData(data)).not.toThrow();
  });
});
