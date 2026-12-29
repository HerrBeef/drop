import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cpus: vi.fn(),
  totalmem: vi.fn(),
  freemem: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  currentCpus: [] as Array<{
    times: {
      user: number;
      nice: number;
      sys: number;
      idle: number;
      irq: number;
    };
  }>,
}));

vi.mock("os", () => ({
  default: {
    cpus: mocks.cpus,
    totalmem: mocks.totalmem,
    freemem: mocks.freemem,
  },
}));

vi.mock("./realtime", () => ({
  subscribeToRealtimeSystemData: mocks.subscribe,
  publishSystemData: mocks.publish,
}));

function sample(user: number, sys: number, idle: number) {
  return [
    { times: { user, nice: 0, sys, idle, irq: 0 } },
    { times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } },
  ];
}

describe("system manager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.clearAllMocks();
    mocks.currentCpus = sample(10, 10, 80);
    mocks.cpus.mockImplementation(() => mocks.currentCpus);
    mocks.totalmem.mockReturnValue(16_000);
    mocks.freemem.mockReturnValue(8_000);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("returns undefined until a second CPU sample is available", async () => {
    const { default: manager } = await import("./index");

    expect(manager.getSystemData()).toBeUndefined();
  });

  it("calculates CPU load and includes memory and core counts", async () => {
    const { default: manager } = await import("./index");
    manager.getSystemData();
    mocks.currentCpus = sample(25, 20, 155);

    expect(manager.getSystemData()).toEqual({
      cpuLoad: 25,
      totalRam: 16_000,
      freeRam: 8_000,
      cpuCores: 2,
    });
  });

  it("notifies listeners and publishes on each interval after initialization", async () => {
    const { default: manager } = await import("./index");
    const callback = vi.fn();
    manager.listen("user-1", "listener-1", callback);
    manager.getSystemData();
    mocks.currentCpus = sample(25, 20, 155);

    await vi.advanceTimersByTimeAsync(3000);

    expect(callback).toHaveBeenCalledWith({
      cpuLoad: 25,
      totalRam: 16_000,
      freeRam: 8_000,
      cpuCores: 2,
    });
    expect(mocks.publish).toHaveBeenCalledTimes(1);
  });

  it("does not publish during the first interval without CPU history", async () => {
    await import("./index");

    await vi.advanceTimersByTimeAsync(3000);

    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("supports independent listeners and unlisten", async () => {
    const { default: manager } = await import("./index");
    const first = vi.fn();
    const second = vi.fn();
    manager.listen("user-1", "one", first);
    manager.listen("user-1", "two", second);
    manager.listen("user-2", "one", second);
    manager.unlisten("user-1", "one");
    manager.getSystemData();
    mocks.currentCpus = sample(25, 20, 155);

    await vi.advanceTimersByTimeAsync(3000);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("subscribes to remote system data", async () => {
    await import("./index");

    expect(mocks.subscribe).toHaveBeenCalledTimes(1);
    expect(mocks.subscribe.mock.calls[0][0]).toBeInstanceOf(Map);
  });
});
