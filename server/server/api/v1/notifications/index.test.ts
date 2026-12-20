import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  fetchAllACLs: vi.fn(),
  notificationFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserIdACL: mocks.getUserIdACL,
    fetchAllACLs: mocks.fetchAllACLs,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    notification: { findMany: mocks.notificationFindMany },
  },
}));

describe("GET /api/v1/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.fetchAllACLs.mockResolvedValue(["user:notifications:read"]);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects with 500 when ACLs cannot be fetched", async () => {
    mocks.fetchAllACLs.mockResolvedValue(undefined);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 500,
    });
  });

  it("returns the user's notifications newest first", async () => {
    const notifications = [
      { id: "n2", title: "Newer", created: "2026-01-02" },
      { id: "n1", title: "Older", created: "2026-01-01" },
    ];
    mocks.notificationFindMany.mockResolvedValue(notifications);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(notifications);
    expect(mocks.notificationFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: "user-1" }),
        orderBy: { created: "desc" },
      }),
    );
  });

  it("filters notifications by the user's ACLs", async () => {
    mocks.fetchAllACLs.mockResolvedValue(["user:read", "user:store:read"]);
    mocks.notificationFindMany.mockResolvedValue([]);

    await listHandler(makeEvent({}));

    expect(mocks.notificationFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          acls: { hasSome: ["user:read", "user:store:read"] },
        }),
      }),
    );
  });
});
