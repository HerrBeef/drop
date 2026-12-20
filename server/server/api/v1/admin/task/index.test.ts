import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import startHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  fetchAllACLs: vi.fn(),
  taskFindMany: vi.fn(),
  runningTasks: vi.fn(),
  dailyTasks: vi.fn(),
  weeklyTasks: vi.fn(),
  runTaskGroupByName: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    allowSystemACL: mocks.allowSystemACL,
    fetchAllACLs: mocks.fetchAllACLs,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { task: { findMany: mocks.taskFindMany } },
}));

vi.mock("~/server/internal/tasks", () => ({
  default: {
    runningTasks: mocks.runningTasks,
    dailyTasks: mocks.dailyTasks,
    weeklyTasks: mocks.weeklyTasks,
    runTaskGroupByName: mocks.runTaskGroupByName,
  },
}));

vi.mock("~/server/internal/tasks/group", () => ({
  taskGroups: {
    "cleanup:invitations": {},
    "cleanup:sessions": {},
    "check:update": {},
  },
}));

describe("GET /api/v1/admin/task", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.fetchAllACLs.mockResolvedValue(["system:task:read"]);
    mocks.runningTasks.mockResolvedValue([{ id: "t1" }]);
    mocks.taskFindMany.mockResolvedValue([]);
    mocks.dailyTasks.mockResolvedValue(["cleanup:invitations"]);
    mocks.weeklyTasks.mockResolvedValue(["cleanup:objects"]);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects with 403 when ACLs are missing", async () => {
    mocks.fetchAllACLs.mockResolvedValue(undefined);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns running, historical, daily, weekly and other tasks", async () => {
    mocks.taskFindMany.mockResolvedValue([{ id: "h1", name: "Old task" }]);

    const result = await listHandler(makeEvent({}));

    expect(result.runningTasks).toEqual(["t1"]);
    expect(result.historicalTasks).toEqual([{ id: "h1", name: "Old task" }]);
    expect(result.dailyTasks).toEqual(["cleanup:invitations"]);
    expect(result.weeklyTasks).toEqual(["cleanup:objects"]);
    expect(result.other).toContain("import:check-integrity");
  });

  it("limits historical tasks to 32, newest first", async () => {
    await listHandler(makeEvent({}));

    expect(mocks.taskFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 32,
        orderBy: { ended: "desc" },
      }),
    );
  });
});

describe("POST /api/v1/admin/task", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      startHandler(makeEvent({ body: { taskGroup: "check:update" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("starts a valid task group", async () => {
    mocks.runTaskGroupByName.mockResolvedValue("task-id-1");

    const result = await startHandler(
      makeEvent({ body: { taskGroup: "check:update" } }),
    );

    expect(result).toEqual({ id: "task-id-1" });
    expect(mocks.runTaskGroupByName).toHaveBeenCalledWith("check:update");
  });

  it("rejects with 400 for an invalid task group", async () => {
    await expect(
      startHandler(makeEvent({ body: { taskGroup: "bogus" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.runTaskGroupByName).not.toHaveBeenCalled();
  });

  it("rejects with 500 when the task cannot be started", async () => {
    mocks.runTaskGroupByName.mockResolvedValue(undefined);
    await expect(
      startHandler(makeEvent({ body: { taskGroup: "check:update" } })),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  it("rejects with 400 when taskGroup is missing", async () => {
    await expect(startHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
