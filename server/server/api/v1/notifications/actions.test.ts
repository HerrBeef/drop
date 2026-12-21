import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import clearHandler from "./clear.post";
import readAllHandler from "./readall.post";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  fetchAllACLs: vi.fn(),
  allowSystemACL: vi.fn(),
  notificationDeleteMany: vi.fn(),
  notificationUpdateMany: vi.fn(),
  notificationFindFirst: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserIdACL: mocks.getUserIdACL,
    fetchAllACLs: mocks.fetchAllACLs,
    allowSystemACL: mocks.allowSystemACL,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    notification: {
      deleteMany: mocks.notificationDeleteMany,
      updateMany: mocks.notificationUpdateMany,
      findFirst: mocks.notificationFindFirst,
    },
  },
}));

describe("POST /api/v1/notifications/clear", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.fetchAllACLs.mockResolvedValue(["user:read"]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(clearHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects with 500 when ACLs cannot be fetched", async () => {
    mocks.fetchAllACLs.mockResolvedValue(undefined);
    await expect(clearHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("deletes all the user's notifications matching their ACLs", async () => {
    mocks.notificationDeleteMany.mockResolvedValue({ count: 3 });

    await clearHandler(makeEvent({}));

    expect(mocks.notificationDeleteMany).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        acls: { hasSome: ["user:read"] },
      },
    });
  });
});

describe("POST /api/v1/notifications/readall", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.fetchAllACLs.mockResolvedValue(["user:read"]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(readAllHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("marks all matching notifications as read", async () => {
    mocks.notificationUpdateMany.mockResolvedValue({ count: 5 });

    await readAllHandler(makeEvent({}));

    expect(mocks.notificationUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        acls: { hasSome: ["user:read"] },
      },
      data: { read: true },
    });
  });
});

describe("GET /api/v1/notifications/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.allowSystemACL.mockResolvedValue(false);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "n1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the notification", async () => {
    const notification = { id: "n1", title: "Hello" };
    mocks.notificationFindFirst.mockResolvedValue(notification);

    const result = await getHandler(makeEvent({ params: { id: "n1" } }));

    expect(result).toEqual(notification);
    expect(mocks.notificationFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "n1",
          userId: { in: ["user-1"] },
        }),
      }),
    );
  });

  it("rejects with 400 for an unknown id", async () => {
    mocks.notificationFindFirst.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("includes system notifications for admins", async () => {
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.notificationFindFirst.mockResolvedValue({ id: "n1" });

    await getHandler(makeEvent({ params: { id: "n1" } }));

    expect(mocks.notificationFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ["user-1", "system"] },
        }),
      }),
    );
  });
});

describe("DELETE /api/v1/notifications/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.allowSystemACL.mockResolvedValue(false);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "n1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the notification", async () => {
    mocks.notificationDeleteMany.mockResolvedValue({ count: 1 });

    const result = await deleteHandler(makeEvent({ params: { id: "n1" } }));

    expect(result).toEqual({});
    expect(mocks.notificationDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "n1",
          userId: { in: ["user-1"] },
        }),
      }),
    );
  });

  it("rejects with 400 when nothing was deleted", async () => {
    mocks.notificationDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("includes system notifications for admins", async () => {
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.notificationDeleteMany.mockResolvedValue({ count: 1 });

    await deleteHandler(makeEvent({ params: { id: "n1" } }));

    expect(mocks.notificationDeleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ["user-1", "system"] },
        }),
      }),
    );
  });
});
