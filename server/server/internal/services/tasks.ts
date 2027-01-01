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
 *
 * ACL checks use AND semantics (every task ACL must be held by the caller),
 * matching the existing WebSocket task-connect authorization path.
 */
class TaskService {
  /**
   * Check whether the caller holds every ACL required by a task.
   * Tasks with no ACLs are visible to everyone.
   */
  private checkTaskAcls(taskAcls: string[], callerAcls: GlobalACL[]): boolean {
    if (taskAcls.length === 0) return true;
    return taskAcls.every((a) => callerAcls.includes(a as GlobalACL));
  }

  /**
   * List running tasks visible to the caller (ACL-filtered).
   */
  listRunningTasks(callerAcls: GlobalACL[]): TaskSummary[] {
    return taskHandler
      .runningTasks()
      .filter((t) => this.checkTaskAcls(t.acls, callerAcls))
      .map((t) => ({
        id: t.id,
        name: t.name,
        taskGroup: t.taskGroup,
        success: t.success,
        progress: t.progress,
        started: t.startTime,
        ended: t.endTime,
        error: t.error,
      }));
  }

  /**
   * List historical tasks visible to the caller, paginated.
   *
   * Authorization uses AND semantics: the caller must hold every ACL
   * listed on a task (matching getTaskDetail and the WebSocket connect
   * path). The database query uses hasSome as a superset filter, then
   * AND-filtering is applied in memory before pagination and counting.
   */
  async listHistoricalTasks(
    callerAcls: GlobalACL[],
    options: { page?: number; pageSize?: number } = {},
  ): Promise<PaginatedResult<TaskSummary>> {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 32));

    // Superset query: tasks sharing at least one ACL with the caller,
    // plus tasks with no ACLs (visible to everyone).
    const where = {
      OR: [{ acls: { hasSome: callerAcls } }, { acls: { isEmpty: true } }],
    };

    const candidates = await prisma.task.findMany({
      where,
      orderBy: { ended: "desc" },
    });

    // Apply AND-semantics authorization filter in memory.
    const authorized = candidates.filter((t) =>
      this.checkTaskAcls(t.acls, callerAcls),
    );

    const total = authorized.length;
    const paginated = authorized.slice((page - 1) * pageSize, page * pageSize);

    const entries: TaskSummary[] = paginated.map((t) => ({
      id: t.id,
      name: t.name,
      taskGroup: t.taskGroup,
      success: t.success,
      progress: t.progress,
      started: t.started.toISOString(),
      ended: t.ended.toISOString(),
      error: t.error as { title: string; description: string } | undefined,
    }));

    return {
      entries,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Get full detail for a single task, including logs and actions.
   * Works for both running and historical tasks.
   * Returns undefined if the task doesn't exist or the caller lacks access.
   */
  async getTaskDetail(
    taskId: string,
    callerAcls: GlobalACL[],
  ): Promise<TaskDetail | undefined> {
    // Check running tasks first — use getRunningTask for full data incl. logs
    const running = taskHandler.getRunningTask(taskId);
    if (running) {
      if (!this.checkTaskAcls(running.acls, callerAcls)) return undefined;
      return {
        id: running.id,
        name: running.name,
        taskGroup: running.taskGroup,
        success: running.success,
        progress: running.progress,
        started: running.startTime,
        ended: running.endTime,
        error: running.error,
        log: running.log,
        actions: running.actions,
      };
    }

    // Fall back to historical tasks
    const historical = await prisma.task.findFirst({
      where: { id: taskId },
      orderBy: { started: "desc" },
    });
    if (!historical) return undefined;

    if (!this.checkTaskAcls(historical.acls, callerAcls)) return undefined;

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
}

export const taskService = new TaskService();
export default taskService;
