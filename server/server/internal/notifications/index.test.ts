import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationModel } from "~/prisma/client/models";
import type { GlobalACL } from "../acls";
import notificationSystem from "./index";
import type { NotificationCreateArgs } from "./index";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  findMany: vi.fn(),
  findUsers: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    notification: { upsert: mocks.upsert, findMany: mocks.findMany },
    user: { findMany: mocks.findUsers },
  },
}));

vi.mock("./realtime", () => ({
  subscribeToRealtimeNotifications: mocks.subscribe,
  publishNotification: mocks.publish,
}));

const subscribedListeners = mocks.subscribe.mock.calls[0]?.[0];

const args: NotificationCreateArgs = {
  title: "Title",
  description: "Description",
  actions: [],
  nonce: "nonce-1",
  acls: ["user-1:read" as GlobalACL],
};

function notification(userId = "user-1"): NotificationModel {
  return { id: `notification-${userId}`, userId, ...args } as NotificationModel;
}

describe("notification system", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.subscribe.mockReturnValue(vi.fn());
    mocks.findMany.mockResolvedValue([]);
    mocks.findUsers.mockResolvedValue([]);
    mocks.upsert.mockImplementation(async ({ create }) =>
      notification(create.userId),
    );
  });

  it("subscribes to remote notifications", () => {
    expect(subscribedListeners).toBeInstanceOf(Map);
  });

  it("catches listeners up in creation order with ACL filtering", async () => {
    const existing = notification();
    mocks.findMany.mockResolvedValue([existing]);
    const callback = vi.fn();

    notificationSystem.listen(
      "user-1",
      ["user-1:read" as GlobalACL],
      "listener-1",
      callback,
    );
    await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(existing));

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1", acls: { hasSome: ["user-1:read"] } },
      orderBy: { created: "asc" },
    });
  });

  it("stops delivering to removed listeners", async () => {
    const callback = vi.fn();
    notificationSystem.listen(
      "user-1",
      ["user-1:read" as GlobalACL],
      "listener-1",
      callback,
    );
    notificationSystem.unlisten("user-1", "listener-1");
    callback.mockClear();

    await notificationSystem.push("user-1", args);

    expect(callback).not.toHaveBeenCalled();
  });

  it("requires a nonce", async () => {
    await expect(
      notificationSystem.push("user-1", { ...args, nonce: "" }),
    ).rejects.toThrow("No nonce in notificationCreateArgs");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("upserts and publishes notifications", async () => {
    await notificationSystem.push("user-1", args);

    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { userId_nonce: { nonce: "nonce-1", userId: "user-1" } },
      update: args,
      create: { userId: "user-1", ...args },
    });
    expect(mocks.publish).toHaveBeenCalledWith("user-1", notification());
  });

  it("only notifies local listeners with intersecting ACLs", async () => {
    const matching = vi.fn();
    const other = vi.fn();
    notificationSystem.listen(
      "user-1",
      ["user-1:read" as GlobalACL],
      "matching",
      matching,
    );
    notificationSystem.listen("user-1", ["admin" as GlobalACL], "other", other);
    matching.mockClear();
    other.mockClear();

    await notificationSystem.push("user-1", args);

    expect(matching).toHaveBeenCalledWith(notification());
    expect(other).not.toHaveBeenCalled();
  });

  it("pushes to every non-system user", async () => {
    mocks.findUsers.mockResolvedValue([{ id: "user-1" }, { id: "user-2" }]);

    await notificationSystem.pushAll(args);

    expect(mocks.findUsers).toHaveBeenCalledWith({
      where: { id: { not: "system" } },
      select: { id: true },
    });
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
  });

  it("limits system pushes to administrators", async () => {
    mocks.findUsers.mockResolvedValue([{ id: "admin-1" }]);

    await notificationSystem.systemPush(args);

    expect(mocks.findUsers).toHaveBeenCalledWith({
      where: { id: { not: "system" }, admin: true },
      select: { id: true },
    });
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
  });
});
