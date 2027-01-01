import { describe, it, expect, beforeEach, vi } from "vitest";
import type { GlobalACL } from "../acls";
import { taskService } from "./tasks";

const mocks = vi.hoisted(() => ({
  runningTasks: vi.fn(),
  getRunningTask: vi.fn(),
  taskFindMany: vi.fn(),
  taskFindFirst: vi.fn(),
  taskCount: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    task: {
      findMany: mocks.taskFindMany,
      findFirst: mocks.taskFindFirst,
      count: mocks.taskCount,
    },
  },
}));

vi.mock("~/server/internal/tasks", () => ({
  default: {
    runningTasks: mocks.runningTasks,
    getRunningTask: mocks.getRunningTask,
  },
}));

const adminAcls: GlobalACL[] = ["system:task:read", "system:audit:read"];
const userAcls: GlobalACL[] = ["user:read"];

describe("taskService.listRunningTasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns running tasks visible to the caller", () => {
    mocks.runningTasks.mockReturnValue([
      {
        id: "task-1",
        name: "Cleanup",
        taskGroup: "cleanup:sessions",
        success: false,
        progress: 50,
        startTime: "2026-01-01T00:00:00Z",
        endTime: undefined,
        error: undefined,
        acls: [],
      },
    ]);

    const result = taskService.listRunningTasks(adminAcls);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("task-1");
  });

  it("filters out running tasks the caller lacks ACLs for", () => {
    mocks.runningTasks.mockReturnValue([
      {
        id: "task-1",
        name: "Admin Task",
        taskGroup: "cleanup:sessions",
        success: false,
        progress: 50,
        startTime: "2026-01-01T00:00:00Z",
        endTime: undefined,
        error: undefined,
        acls: ["system:task:read"],
      },
      {
        id: "task-2",
        name: "Public Task",
        taskGroup: "cleanup:sessions",
        success: false,
        progress: 25,
        startTime: "2026-01-01T00:00:00Z",
        endTime: undefined,
        error: undefined,
        acls: [],
      },
    ]);

    // User lacks system:task:read — should only see the public task
    const result = taskService.listRunningTasks(userAcls);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("task-2");
  });

  it("uses AND semantics: caller must hold every task ACL", () => {
    mocks.runningTasks.mockReturnValue([
      {
        id: "task-1",
        name: "Multi-ACL Task",
        taskGroup: "cleanup:sessions",
        success: false,
        progress: 50,
        startTime: "2026-01-01T00:00:00Z",
        endTime: undefined,
        error: undefined,
        acls: ["system:task:read", "system:audit:read"],
      },
    ]);

    // Has both ACLs — allowed
    expect(taskService.listRunningTasks(adminAcls)).toHaveLength(1);

    // Has only one of the two required ACLs — denied
    const partialAcls: GlobalACL[] = ["system:task:read"];
    expect(taskService.listRunningTasks(partialAcls)).toHaveLength(0);
  });
});

describe("taskService.listHistoricalTasks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns paginated historical tasks", async () => {
    mocks.taskFindMany.mockResolvedValue([
      {
        id: "task-1",
        name: "Task 1",
        taskGroup: "cleanup:sessions",
        success: true,
        progress: 100,
        started: new Date("2026-01-01T00:00:00Z"),
        ended: new Date("2026-01-01T01:00:00Z"),
        error: null,
        acls: [],
      },
      {
        id: "task-2",
        name: "Task 2",
        taskGroup: "cleanup:objects",
        success: false,
        progress: 80,
        started: new Date("2026-01-02T00:00:00Z"),
        ended: new Date("2026-01-02T01:00:00Z"),
        error: { title: "Error", description: "Failed" },
        acls: [],
      },
    ]);

    const result = await taskService.listHistoricalTasks(adminAcls, {
      page: 1,
      pageSize: 10,
    });

    expect(result.entries).toHaveLength(2);
    expect(result.total).toBe(2);
    expect(result.page).toBe(1);
    expect(result.totalPages).toBe(1);
  });

  it("applies AND-semantics filtering for multi-ACL tasks", async () => {
    mocks.taskFindMany.mockResolvedValue([
      {
        id: "task-1",
        name: "Public Task",
        taskGroup: "cleanup:sessions",
        success: true,
        progress: 100,
        started: new Date("2026-01-01T00:00:00Z"),
        ended: new Date("2026-01-01T01:00:00Z"),
        error: null,
        acls: [],
      },
      {
        id: "task-2",
        name: "Multi-ACL Task",
        taskGroup: "cleanup:objects",
        success: true,
        progress: 100,
        started: new Date("2026-01-02T00:00:00Z"),
        ended: new Date("2026-01-02T01:00:00Z"),
        error: null,
        acls: ["system:task:read", "system:audit:read"],
      },
    ]);

    // Caller with both ACLs sees both tasks
    const fullResult = await taskService.listHistoricalTasks(adminAcls);
    expect(fullResult.entries).toHaveLength(2);
    expect(fullResult.total).toBe(2);

    // Caller with only one of the two required ACLs sees only the public task
    const partialAcls: GlobalACL[] = ["system:task:read"];
    const partialResult = await taskService.listHistoricalTasks(partialAcls);
    expect(partialResult.entries).toHaveLength(1);
    expect(partialResult.entries[0].id).toBe("task-1");
    expect(partialResult.total).toBe(1);
  });

  it("paginates after authorization filtering", async () => {
    mocks.taskFindMany.mockResolvedValue([
      {
        id: "task-1",
        name: "Task 1",
        taskGroup: "cleanup:sessions",
        success: true,
        progress: 100,
        started: new Date("2026-01-01T00:00:00Z"),
        ended: new Date("2026-01-01T01:00:00Z"),
        error: null,
        acls: [],
      },
      {
        id: "task-2",
        name: "Task 2",
        taskGroup: "cleanup:objects",
        success: true,
        progress: 100,
        started: new Date("2026-01-02T00:00:00Z"),
        ended: new Date("2026-01-02T01:00:00Z"),
        error: null,
        acls: [],
      },
      {
        id: "task-3",
        name: "Task 3",
        taskGroup: "cleanup:audit-logs",
        success: true,
        progress: 100,
        started: new Date("2026-01-03T00:00:00Z"),
        ended: new Date("2026-01-03T01:00:00Z"),
        error: null,
        acls: [],
      },
    ]);

    const page1 = await taskService.listHistoricalTasks(adminAcls, {
      page: 1,
      pageSize: 2,
    });
    expect(page1.entries).toHaveLength(2);
    expect(page1.total).toBe(3);
    expect(page1.totalPages).toBe(2);

    const page2 = await taskService.listHistoricalTasks(adminAcls, {
      page: 2,
      pageSize: 2,
    });
    expect(page2.entries).toHaveLength(1);
    expect(page2.total).toBe(3);
  });
});

describe("taskService.getTaskDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns full details for a running task including logs", async () => {
    mocks.getRunningTask.mockReturnValue({
      id: "task-1",
      name: "Running Task",
      taskGroup: "cleanup:sessions",
      success: false,
      progress: 50,
      startTime: "2026-01-01T00:00:00Z",
      endTime: undefined,
      error: undefined,
      log: ["log line 1", "log line 2"],
      actions: ["view:http://example.com"],
      acls: [],
      clients: new Map(),
    });

    const result = await taskService.getTaskDetail("task-1", adminAcls);

    expect(result).toBeDefined();
    expect(result?.log).toEqual(["log line 1", "log line 2"]);
    expect(result?.actions).toEqual(["view:http://example.com"]);
  });

  it("denies access to running tasks without required ACLs", async () => {
    mocks.getRunningTask.mockReturnValue({
      id: "task-1",
      name: "Admin Task",
      taskGroup: "cleanup:sessions",
      success: false,
      progress: 50,
      startTime: "2026-01-01T00:00:00Z",
      endTime: undefined,
      error: undefined,
      log: [],
      actions: [],
      acls: ["system:task:read"],
      clients: new Map(),
    });

    const result = await taskService.getTaskDetail("task-1", userAcls);
    expect(result).toBeUndefined();
  });

  it("returns full details for a historical task", async () => {
    mocks.getRunningTask.mockReturnValue(undefined);
    mocks.taskFindFirst.mockResolvedValue({
      id: "task-1",
      name: "Historical Task",
      taskGroup: "cleanup:sessions",
      success: true,
      progress: 100,
      started: new Date("2026-01-01T00:00:00Z"),
      ended: new Date("2026-01-01T01:00:00Z"),
      error: null,
      log: ["done"],
      actions: [],
      acls: [],
    });

    const result = await taskService.getTaskDetail("task-1", adminAcls);

    expect(result).toBeDefined();
    expect(result?.log).toEqual(["done"]);
  });

  it("returns undefined for nonexistent tasks", async () => {
    mocks.getRunningTask.mockReturnValue(undefined);
    mocks.taskFindFirst.mockResolvedValue(null);

    const result = await taskService.getTaskDetail("nonexistent", adminAcls);
    expect(result).toBeUndefined();
  });

  it("denies access to historical tasks without required ACLs", async () => {
    mocks.getRunningTask.mockReturnValue(undefined);
    mocks.taskFindFirst.mockResolvedValue({
      id: "task-1",
      name: "Admin Task",
      taskGroup: "cleanup:sessions",
      success: true,
      progress: 100,
      started: new Date("2026-01-01T00:00:00Z"),
      ended: new Date("2026-01-01T01:00:00Z"),
      error: null,
      log: [],
      actions: [],
      acls: ["system:task:read"],
    });

    const result = await taskService.getTaskDetail("task-1", userAcls);
    expect(result).toBeUndefined();
  });
});
