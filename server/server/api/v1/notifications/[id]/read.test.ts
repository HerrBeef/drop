import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./read.post";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  allowSystemACL: vi.fn(),
  updateManyAndReturn: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserIdACL: mocks.getUserIdACL,
    allowSystemACL: mocks.allowSystemACL,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    notification: { updateManyAndReturn: mocks.updateManyAndReturn },
  },
}));

describe("POST /api/v1/notifications/[id]/read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.allowSystemACL.mockResolvedValue(false);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "n1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the notification id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("marks a notification as read", async () => {
    const notification = { id: "n1", read: true };
    mocks.updateManyAndReturn.mockResolvedValue([notification]);

    const result = await handler(makeEvent({ params: { id: "n1" } }));

    expect(result).toEqual(notification);
    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: "n1",
          userId: { in: ["user-1"] },
        }),
        data: { read: true },
      }),
    );
  });

  it("rejects with 400 for an unknown notification id", async () => {
    mocks.updateManyAndReturn.mockResolvedValue([]);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("includes system notifications for users with system perms", async () => {
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.updateManyAndReturn.mockResolvedValue([{ id: "n1", read: true }]);

    await handler(makeEvent({ params: { id: "n1" } }));

    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ["user-1", "system"] },
        }),
      }),
    );
  });

  it("does not include system notifications without system perms", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    mocks.updateManyAndReturn.mockResolvedValue([{ id: "n1", read: true }]);

    await handler(makeEvent({ params: { id: "n1" } }));

    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: { in: ["user-1"] },
        }),
      }),
    );
  });
});
