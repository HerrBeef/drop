import { beforeEach, describe, expect, it, vi } from "vitest";
import manager from "./index";

const mocks = vi.hoisted(() => {
  const cache = { get: vi.fn(), set: vi.fn() };
  return {
    cache,
    createCache: vi.fn(() => cache),
    count: vi.fn(),
    getNumberActiveSessions: vi.fn(),
  };
});

vi.mock("../cache", () => ({
  default: { createCache: mocks.createCache },
}));

vi.mock("../db/database", () => ({
  default: { user: { count: mocks.count } },
}));

vi.mock("../session", () => ({
  default: { getNumberActiveSessions: mocks.getNumberActiveSessions },
}));

describe("user stats manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cache.get.mockResolvedValue(null);
    mocks.cache.set.mockResolvedValue(undefined);
    mocks.count.mockResolvedValue(4);
    mocks.getNumberActiveSessions.mockResolvedValue(2);
  });

  it("caches active sessions", async () => {
    await manager.cacheUserSessions();

    expect(mocks.cache.set).toHaveBeenCalledWith("activeSessions", 2);
  });

  it("caches sessions and non-system user count", async () => {
    await manager.cacheUserStats();

    expect(mocks.count).toHaveBeenCalledWith({
      where: { id: { not: "system" } },
    });
    expect(mocks.cache.set).toHaveBeenCalledWith("activeSessions", 2);
    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 4);
  });

  it("returns cached stats without refreshing", async () => {
    mocks.cache.get.mockImplementation(async (key: string) => {
      return key === "activeSessions" ? 3 : 5;
    });

    await expect(manager.getUserStats()).resolves.toEqual({
      activeSessions: 3,
      userCount: 5,
    });
    expect(mocks.count).not.toHaveBeenCalled();
  });

  it("refreshes when either cached value is missing", async () => {
    mocks.cache.get.mockImplementation(async (key: string) => {
      if (key === "activeSessions") return null;
      return 5;
    });
    mocks.cache.set.mockImplementation(async (key: string, value: number) => {
      mocks.cache.get.mockResolvedValueOnce(
        key === "activeSessions" ? value : 5,
      );
    });

    await manager.getUserStats();

    expect(mocks.getNumberActiveSessions).toHaveBeenCalledTimes(1);
    expect(mocks.count).toHaveBeenCalledTimes(1);
  });

  it("falls back to zero for missing counts", async () => {
    mocks.count.mockResolvedValue(null);

    await manager.cacheUserStats();

    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 0);
  });

  it("increments the cached user count", async () => {
    mocks.cache.get.mockResolvedValue(5);

    await manager.addUser();

    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 6);
  });

  it("starts adding from zero when the count is not cached", async () => {
    mocks.cache.get.mockResolvedValue(null);

    await manager.addUser();

    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 1);
  });

  it("decrements the user count and refreshes sessions", async () => {
    mocks.cache.get.mockResolvedValue(5);

    await manager.deleteUser();

    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 4);
    expect(mocks.cache.set).toHaveBeenCalledWith("activeSessions", 2);
  });

  it("does not decrement below zero for an uncached count", async () => {
    mocks.cache.get.mockResolvedValue(null);

    await manager.deleteUser();

    expect(mocks.cache.set).toHaveBeenCalledWith("userCount", 0);
  });
});
