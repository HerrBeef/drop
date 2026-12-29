import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationModel } from "~/prisma/client/models";
import type { GlobalACL } from "../acls";
import { RealtimeChannel } from "../realtime";
import type { NotificationEvent } from "../realtime";
import {
  publishNotification,
  subscribeToRealtimeNotifications,
} from "./realtime";

const mocks = vi.hoisted(() => ({
  getRealtimeBus: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("../realtime", () => ({
  RealtimeChannel: { Notification: "drop_notification" },
  getRealtimeBus: mocks.getRealtimeBus,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

const notification = {
  id: "notification-1",
  userId: "user-1",
  title: "Title",
  acls: ["user-1:read"],
} as NotificationModel;

function makeEvent(): NotificationEvent {
  return {
    type: RealtimeChannel.Notification,
    userId: "user-1",
    notification,
  };
}

describe("notification realtime", () => {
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

  it("dispatches remote notifications to listeners with matching ACLs", () => {
    const matching = vi.fn();
    const other = vi.fn();
    const listeners = new Map([
      [
        "user-1",
        new Map([
          ["one", { callback: matching, acls: ["user-1:read" as GlobalACL] }],
          ["two", { callback: other, acls: ["admin" as GlobalACL] }],
        ]),
      ],
    ]);
    subscribeToRealtimeNotifications(listeners);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: NotificationEvent,
    ) => void;

    listener(makeEvent());

    expect(matching).toHaveBeenCalledWith(notification);
    expect(other).not.toHaveBeenCalled();
  });

  it("ignores other channels and unknown users", () => {
    const callback = vi.fn();
    const listeners = new Map([
      [
        "user-1",
        new Map([["one", { callback, acls: ["user-1:read" as GlobalACL] }]]),
      ],
    ]);
    subscribeToRealtimeNotifications(listeners);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: NotificationEvent,
    ) => void;

    listener({
      ...makeEvent(),
      type: "drop_system_data",
    } as unknown as NotificationEvent);
    listener({ ...makeEvent(), userId: "missing" });

    expect(callback).not.toHaveBeenCalled();
  });

  it("logs callback failures without blocking other listeners", () => {
    const error = new Error("listener failed");
    const first = vi.fn(() => {
      throw error;
    });
    const second = vi.fn();
    const listeners = new Map([
      [
        "user-1",
        new Map([
          ["one", { callback: first, acls: ["user-1:read" as GlobalACL] }],
          ["two", { callback: second, acls: ["user-1:read" as GlobalACL] }],
        ]),
      ],
    ]);
    subscribeToRealtimeNotifications(listeners);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: NotificationEvent,
    ) => void;

    listener(makeEvent());

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error },
      "Failed to dispatch remote notification",
    );
    expect(second).toHaveBeenCalledWith(notification);
  });

  it("returns a no-op subscription when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(subscribeToRealtimeNotifications(new Map())).not.toThrow();
  });

  it("publishes notifications while connected", () => {
    publishNotification("user-1", notification);

    expect(mocks.publish).toHaveBeenCalledWith(makeEvent());
  });

  it("does not publish while disconnected", () => {
    mocks.getRealtimeBus.mockReturnValue({
      publish: mocks.publish,
      isConnected: false,
    });

    publishNotification("user-1", notification);

    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("logs asynchronous publish failures", async () => {
    const error = new Error("publish failed");
    mocks.publish.mockRejectedValue(error);

    publishNotification("user-1", notification);
    await Promise.resolve();

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, userId: "user-1" },
      "Failed to publish notification",
    );
  });

  it("ignores publish failures when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(() => publishNotification("user-1", notification)).not.toThrow();
  });
});
