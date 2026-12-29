import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MinimumRequestObject } from "~/server/h3";
import type { TaskGroup } from "./group";
import type { Task, TaskRunContext } from "./types";

const mocks = vi.hoisted(() => ({
  hasACL: vi.fn(),
  create: vi.fn(),
  findFirst: vi.fn(),
  publish: vi.fn(),
  subscribe: vi.fn(),
  loggerWarn: vi.fn(),
  loggerError: vi.fn(),
  builders: {
    invitations: vi.fn(),
    sessions: vi.fn(),
    auditLogs: vi.fn(),
    update: vi.fn(),
    objects: vi.fn(),
    integrity: vi.fn(),
    launchbox: vi.fn(),
  },
}));

vi.mock("../acls", () => ({
  default: { hasACL: mocks.hasACL },
}));

vi.mock("../db/database", () => ({
  default: {
    task: { create: mocks.create, findFirst: mocks.findFirst },
  },
}));

vi.mock("./realtime", () => ({
  publishTaskUpdate: mocks.publish,
  subscribeToRealtimeUpdates: mocks.subscribe,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.loggerWarn, error: mocks.loggerError },
}));

vi.mock("./registry/invitations", () => ({
  default: {
    taskGroup: "cleanup:invitations",
    build: mocks.builders.invitations,
  },
}));
vi.mock("./registry/sessions", () => ({
  default: { taskGroup: "cleanup:sessions", build: mocks.builders.sessions },
}));
vi.mock("./registry/audit-logs", () => ({
  default: {
    taskGroup: "cleanup:audit-logs",
    build: mocks.builders.auditLogs,
  },
}));
vi.mock("./registry/update", () => ({
  default: { taskGroup: "check:update", build: mocks.builders.update },
}));
vi.mock("./registry/objects", () => ({
  default: { taskGroup: "cleanup:objects", build: mocks.builders.objects },
}));
vi.mock("./registry/check-integrity", () => ({
  default: {
    taskGroup: "import:check-integrity",
    build: mocks.builders.integrity,
  },
}));
vi.mock("./registry/metadata-launchbox", () => ({
  default: {
    taskGroup: "metadata:launchbox-index",
    build: mocks.builders.launchbox,
  },
}));

function makeTask(
  taskGroup: TaskGroup,
  overrides: Partial<Omit<Task, "id">> = {},
): Omit<Task, "id"> {
  return {
    taskGroup,
    name: `${taskGroup} task`,
    run: vi.fn().mockResolvedValue(undefined),
    acls: [],
    ...overrides,
  };
}

function makeBuiltTask(taskGroup: TaskGroup): Task {
  return { ...makeTask(taskGroup), id: `built-${taskGroup}` };
}

function makePeer() {
  return { send: vi.fn(), close: vi.fn() };
}

const request = {} as MinimumRequestObject;

describe("taskHandler", () => {
  let taskHandler: (typeof import("."))["default"];

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.hasACL.mockResolvedValue(true);
    mocks.create.mockResolvedValue({});
    mocks.findFirst.mockResolvedValue(null);
    mocks.publish.mockResolvedValue(undefined);
    mocks.subscribe.mockReturnValue(vi.fn());
    mocks.builders.invitations.mockImplementation(() =>
      makeBuiltTask("cleanup:invitations"),
    );
    mocks.builders.sessions.mockImplementation(() =>
      makeBuiltTask("cleanup:sessions"),
    );
    mocks.builders.auditLogs.mockImplementation(() =>
      makeBuiltTask("cleanup:audit-logs"),
    );
    mocks.builders.update.mockImplementation(() =>
      makeBuiltTask("check:update"),
    );
    mocks.builders.objects.mockImplementation(() =>
      makeBuiltTask("cleanup:objects"),
    );
    mocks.builders.integrity.mockImplementation(() =>
      makeBuiltTask("import:check-integrity"),
    );
    mocks.builders.launchbox.mockImplementation(() =>
      makeBuiltTask("metadata:launchbox-index"),
    );
    ({ default: taskHandler } = await import("."));
  });

  async function waitForWrites(count = 1) {
    await vi.waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(count), {
      timeout: 2_000,
    });
  }

  it("runs a task and persists progress, actions, and success", async () => {
    const run = vi.fn(async (context: TaskRunContext) => {
      context.progress(40);
      context.addAction("game:view");
    });

    const id = await taskHandler.create(
      makeTask("import:game", {
        key: "game-1",
        run,
        acls: ["user:read"],
        initialActions: ["library:view"],
      }),
    );
    await waitForWrites();

    expect(run).toHaveBeenCalledOnce();
    expect(mocks.create.mock.calls[0][0].data).toMatchObject({
      id,
      taskGroup: "import:game",
      name: "import:game task",
      success: true,
      progress: 40,
      acls: ["user:read"],
      actions: ["library:view", "game:view"],
    });
    expect(mocks.create.mock.calls[0][0].data.error).toBeUndefined();
    expect(taskHandler.runningTasks()).toEqual([]);
  });

  it("persists task failures with error details", async () => {
    const id = await taskHandler.create(
      makeTask("import:game", {
        run: vi.fn().mockRejectedValue(new Error("boom")),
      }),
    );
    await waitForWrites();

    expect(mocks.create.mock.calls[0][0].data).toMatchObject({
      id,
      success: false,
      error: { title: "An error occurred", description: "Error: boom" },
    });
  });

  it("rejects invalid progress and persists the last valid value", async () => {
    await taskHandler.create(
      makeTask("import:game", {
        run: vi.fn(async (context: TaskRunContext) => {
          context.progress(-1);
          context.progress(101);
          context.progress(50);
        }),
      }),
    );
    await waitForWrites();

    expect(mocks.loggerError).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[0][0].data.progress).toBe(50);
  });

  it("captures structured task logs", async () => {
    await taskHandler.create(
      makeTask("import:game", {
        run: vi.fn(async (context: TaskRunContext) => {
          context.logger.info("hello from task");
        }),
      }),
    );
    await waitForWrites();

    const logs = mocks.create.mock.calls[0][0].data.log as string[];
    expect(
      logs.some((entry) => JSON.parse(entry).msg === "hello from task"),
    ).toBe(true);
  });

  it("rejects duplicate task keys", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await taskHandler.create(
      makeTask("import:game", { key: "duplicate", run: () => gate }),
    );

    await expect(
      taskHandler.create(makeTask("import:version", { key: "duplicate" })),
    ).rejects.toThrow("Task with key already exists");

    release();
    await waitForWrites();
  });

  it("rejects concurrent tasks in a non-concurrent group", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await taskHandler.create(makeTask("cleanup:sessions", { run: () => gate }));

    await expect(
      taskHandler.create(makeTask("cleanup:sessions")),
    ).rejects.toThrow("does not allow concurrent tasks");

    release();
    await waitForWrites();
  });

  it("allows concurrent tasks in a concurrent group", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await taskHandler.create(makeTask("import:game", { run: () => gate }));
    await taskHandler.create(makeTask("import:game", { run: () => gate }));

    expect(taskHandler.runningTasks()).toHaveLength(2);
    release();
    await waitForWrites(2);
  });

  it("tracks running task IDs, keys, and public state", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const id = await taskHandler.create(
      makeTask("import:game", { key: "tracked", run: () => gate }),
    );

    expect(taskHandler.hasTaskID(id)).toBe(true);
    expect(taskHandler.hasTaskKey("tracked")).toBe(true);
    expect(taskHandler.runningTasks()[0]).toMatchObject({
      id,
      key: "tracked",
      log: undefined,
    });

    release();
    await waitForWrites();
    expect(taskHandler.hasTaskID(id)).toBe(false);
    expect(taskHandler.hasTaskKey("tracked")).toBe(false);
  });

  it("sends an error for an unknown task connection", async () => {
    const peer = makePeer();

    await taskHandler.connect("client-1", "missing", peer, request);

    expect(peer.send).toHaveBeenCalledWith(
      "error/missing/Unknown task/Drop couldn't find the task you're looking for.",
    );
    expect(mocks.hasACL).not.toHaveBeenCalled();
  });

  it("checks ACLs and sends catchup when connecting to a running task", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const id = await taskHandler.create(
      makeTask("import:game", { run: () => gate }),
    );
    const peer = makePeer();

    await taskHandler.connect("client-1", id, peer, request);

    expect(mocks.hasACL).toHaveBeenCalledWith(request, []);
    const catchup = JSON.parse(peer.send.mock.calls[0][0]);
    expect(catchup).toMatchObject({ id, progress: 0, success: false });
    expect(taskHandler.runningTasks()[0].clients.has("client-1")).toBe(true);

    release();
    await waitForWrites();
    expect(peer.send).toHaveBeenCalledWith(`disconnect/${id}`);
  });

  it("does not register a client when task ACLs deny access", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const id = await taskHandler.create(
      makeTask("import:game", { run: () => gate }),
    );
    const peer = makePeer();
    mocks.hasACL.mockResolvedValue(false);

    await taskHandler.connect("client-1", id, peer, request);

    expect(peer.send).toHaveBeenCalledWith(
      `error/${id}/Unknown task/Drop couldn't find the task you're looking for.`,
    );
    expect(taskHandler.runningTasks()[0].clients.size).toBe(0);

    release();
    await waitForWrites();
  });

  it("loads a finished task for catchup", async () => {
    mocks.findFirst.mockResolvedValue({
      id: "finished",
      name: "Finished task",
      success: true,
      progress: 100,
      error: null,
      log: ["log"],
      actions: ["game:view"],
      acls: ["user:read"],
    });
    const peer = makePeer();

    await taskHandler.connect("client-1", "finished", peer, request);

    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { id: "finished" },
      orderBy: { started: "desc" },
    });
    expect(JSON.parse(peer.send.mock.calls[0][0])).toMatchObject({
      id: "finished",
      success: true,
      progress: 100,
      log: ["log"],
      actions: ["game:view"],
    });
  });

  it("returns scheduled task groups", () => {
    expect(taskHandler.dailyTasks()).toEqual([
      "cleanup:invitations",
      "cleanup:sessions",
      "check:update",
    ]);
    expect(taskHandler.weeklyTasks()).toEqual(["cleanup:objects"]);
  });

  it("warns when asked to run an unknown task group", async () => {
    await expect(
      taskHandler.runTaskGroupByName("unknown" as TaskGroup),
    ).resolves.toBeUndefined();
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      "No task found for group unknown",
    );
  });

  it("runs daily and weekly tasks when no previous run exists", async () => {
    await taskHandler.triggerDailyTasks();
    await waitForWrites(4);

    expect(mocks.builders.invitations).toHaveBeenCalledOnce();
    expect(mocks.builders.sessions).toHaveBeenCalledOnce();
    expect(mocks.builders.update).toHaveBeenCalledOnce();
    expect(mocks.builders.objects).toHaveBeenCalledOnce();
  });

  it("skips daily and weekly tasks that ran recently", async () => {
    mocks.findFirst.mockResolvedValue({ ended: new Date() });

    await taskHandler.triggerDailyTasks();

    expect(mocks.create).not.toHaveBeenCalled();
    for (const builder of Object.values(mocks.builders)) {
      expect(builder).not.toHaveBeenCalled();
    }
  });

  it("runs stale daily tasks but skips a recent weekly task", async () => {
    mocks.findFirst.mockImplementation(
      (query: { where: { taskGroup: TaskGroup } }) =>
        Promise.resolve({
          ended:
            query.where.taskGroup === "cleanup:objects"
              ? new Date()
              : new Date(0),
        }),
    );

    await taskHandler.triggerDailyTasks();
    await waitForWrites(3);

    expect(mocks.builders.invitations).toHaveBeenCalledOnce();
    expect(mocks.builders.sessions).toHaveBeenCalledOnce();
    expect(mocks.builders.update).toHaveBeenCalledOnce();
    expect(mocks.builders.objects).not.toHaveBeenCalled();
  });
});
