import prisma from "../db/database";
import taskHandler from "../tasks";
import type { GlobalACL } from "../acls";
import type { PaginatedResult, TaskDetail, TaskSummary } from "./types";

/**
 * Task domain service.
 *
 * Extracts running and historical task retrieval into a shared,
 * transport-agnostic service with built-in authorization checks.
 * Both the REST API and MCP tools call this service.
 */
class TaskService {
  /**
   * List running and recent historical tasks visible to the caller.
   */
  async listTasks(
    callerAcls: GlobalACL[],
    options: { page?: number; pageSize?: number } = {},
  ): Promise<PaginatedResult<TaskSummary>> {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 32));

    const running = taskHandler.runningTasks().map((t) => ({
      id: t.id,
      name: t.name,
      taskGroup: t.taskGroup,
      success: t.success,
      progress: t.progress,
      started: t.startTime,
      ended: t.endTime,
      error: t.error,
    }));

    const where = {
      OR: [{ acls: { hasSome: callerAcls } }, { acls: { isEmpty: true } }],
    };

    const [total, historical] = await Promise.all([
      prisma.task.count({ where }),
      prisma.task.findMany({
        where,
        orderBy: { ended: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const historicalSummaries: TaskSummary[] = historical.map((t) => ({
      id: t.id,
      name: t.name,
      taskGroup: t.taskGroup,
      success: t.success,
      progress: t.progress,
      started: t.started.toISOString(),
      ended: t.ended.toISOString(),
      error: t.error as { title: string; description: string } | undefined,
    }));

    const all = [...running, ...historicalSummaries];

    return {
      entries: all,
      total: total + running.length,
      page,
      pageSize,
      totalPages: Math.ceil((total + running.length) / pageSize),
    };
  }

  /**
   * Get full detail for a single task, including logs and actions.
   * Returns undefined if the task doesn't exist or the caller lacks access.
   */
  async getTaskDetail(
    taskId: string,
    callerAcls: GlobalACL[],
  ): Promise<TaskDetail | undefined> {
    // Check running tasks first
    const running = taskHandler.runningTasks().find((t) => t.id === taskId);
    if (running) {
      const allowed = this.checkTaskAcls(running.acls, callerAcls);
      if (!allowed) return undefined;
      return {
        id: running.id,
        name: running.name,
        taskGroup: running.taskGroup,
        success: running.success,
        progress: running.progress,
        started: running.startTime,
        ended: running.endTime,
        error: running.error,
        log: [],
        actions: running.actions.map((a) => JSON.stringify(a)),
      };
    }

    // Fall back to historical tasks
    const historical = await prisma.task.findFirst({
      where: { id: taskId },
      orderBy: { started: "desc" },
    });
    if (!historical) return undefined;

    const allowed = this.checkTaskAcls(historical.acls, callerAcls);
    if (!allowed) return undefined;

    return {
      id: historical.id,
      name: historical.name,
      taskGroup: historical.taskGroup,
      success: historical.success,
      progress: historical.progress,
      started: historical.started.toISOString(),
      ended: historical.ended.toISOString(),
      error: historical.error as
        | { title: string; description: string }
        | undefined,
      log: historical.log,
      actions: historical.actions,
    };
  }

  private checkTaskAcls(taskAcls: string[], callerAcls: GlobalACL[]): boolean {
    if (taskAcls.length === 0) return true;
    return taskAcls.some((a) => callerAcls.includes(a as GlobalACL));
  }
}

export const taskService = new TaskService();
export default taskService;
