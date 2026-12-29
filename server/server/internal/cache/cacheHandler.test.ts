import { afterEach, describe, expect, it, vi } from "vitest";
import { createStorage } from "unstorage";
import memoryDriver from "unstorage/drivers/memory";
import { CacheHandler } from "./cacheHandler";
import cacheHandler from ".";

describe("CacheHandler", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exports a shared cache handler", () => {
    expect(cacheHandler).toBeInstanceOf(CacheHandler);
  });

  it("creates isolated prefixed caches over appCache", async () => {
    const base = createStorage({ driver: memoryDriver() });
    const useStorage = vi.fn(() => base);
    vi.stubGlobal("useStorage", useStorage);
    const handler = new CacheHandler();

    const users = handler.createCache("users");
    const sessions = handler.createCache("sessions");
    await users.setItem("123", { name: "user" });
    await sessions.setItem("123", { name: "session" });

    expect(useStorage).toHaveBeenCalledWith("appCache");
    expect(await users.getItem("123")).toEqual({ name: "user" });
    expect(await sessions.getItem("123")).toEqual({ name: "session" });
    expect((await base.getKeys()).sort()).toEqual([
      "sessions:123",
      "users:123",
    ]);
  });

  it("supports updating and removing cached values", async () => {
    const base = createStorage({ driver: memoryDriver() });
    vi.stubGlobal(
      "useStorage",
      vi.fn(() => base),
    );
    const cache = new CacheHandler().createCache<number>("counters");

    await cache.setItem("visits", 1);
    await cache.setItem("visits", 2);
    expect(await cache.getItem("visits")).toBe(2);

    await cache.removeItem("visits");
    expect(await cache.getItem("visits")).toBeNull();
  });
});
