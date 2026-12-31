import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  send: vi.fn(),
  ref: vi.fn((value: unknown) => ({ value })),
  useState: vi.fn((_key: string, init: () => unknown) => ({
    value: init(),
  })),
}));

vi.stubGlobal("ref", mocks.ref);
vi.stubGlobal("useState", mocks.useState);

vi.mock("~/composables/ws", () => ({
  WebSocketHandler: function () {
    return { listen: mocks.listen, send: mocks.send };
  },
}));

function taskMessage(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: "Test task",
    success: false,
    progress: 0,
    error: undefined,
    log: [],
    actions: [],
    ...overrides,
  };
}

function updateListener() {
  const listener = mocks.listen.mock.calls.at(-1)?.[0];
  if (!listener) throw new Error("WebSocket listener was not registered");
  return listener as (message: string) => void;
}

describe("task composable", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("reuses a healthy task ref without reconnecting", async () => {
    const { useTask } = await import("~/composables/task");
    const task = useTask("task-1");
    updateListener()(
      JSON.stringify(taskMessage("task-1", { log: ["started"] })),
    );

    const sameTask = useTask("task-1");

    expect(sameTask).toBe(task);
    expect(task.value?.log).toEqual(["started"]);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send).toHaveBeenCalledWith("connect/task-1");
  });

  it("appends update logs and replaces state on reset", async () => {
    const { useTask } = await import("~/composables/task");
    const task = useTask("task-1");
    const listener = updateListener();

    listener(JSON.stringify(taskMessage("task-1", { log: ["one"] })));
    listener(
      JSON.stringify(taskMessage("task-1", { log: ["two"], progress: 50 })),
    );

    expect(task.value?.log).toEqual(["one", "two"]);
    expect(task.value?.progress).toBe(50);

    listener(
      JSON.stringify(
        taskMessage("task-1", {
          log: ["fresh"],
          progress: 100,
          reset: true,
        }),
      ),
    );

    expect(task.value?.log).toEqual(["fresh"]);
    expect(task.value?.progress).toBe(100);
  });

  it("reconnects with a new ref after a task error", async () => {
    const { useTask } = await import("~/composables/task");
    const task = useTask("task-1");
    updateListener()("error/task-1/Failed/Description");

    expect(task.value?.error).toEqual({
      title: "Failed",
      description: "Description",
    });

    const reconnected = useTask("task-1");

    expect(reconnected).not.toBe(task);
    expect(reconnected.value).toBeUndefined();
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.send).toHaveBeenLastCalledWith("connect/task-1");
  });
});
