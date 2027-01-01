import type { MinimumRequestObject } from "~/server/h3";
import type { GlobalACL } from "../acls";
import aclManager from "../acls";
import { taskGroups, type TaskGroup } from "./group";
import prisma from "../db/database";
import { ArkErrors } from "arktype";
import pino from "pino";
import { logger } from "~/server/internal/logging";
import { Writable } from "node:stream";

import cleanupInvites from "./registry/invitations";
import cleanupSessions from "./registry/sessions";
import cleanupAuditLogs from "./registry/audit-logs";
import checkUpdate from "./registry/update";
import cleanupObjects from "./registry/objects";
import checkIntegrity from "./registry/check-integrity";
import rebuildLaunchboxIndex from "./registry/metadata-launchbox";

import type {
  DropTask,
  PeerImpl,
  Task,
  TaskActionLink,
  TaskMessage,
  TaskPoolEntry,
  TaskRunContext,
} from "./types";
import { TaskLog } from "./types";
import { publishTaskUpdate, subscribeToRealtimeUpdates } from "./realtime";

// Re-export types and helpers for backward compatibility
export type {
  BuildTask,
  DropTask,
  FinishedTask,
  PeerImpl,
  Task,
  TaskActionLink,
  TaskMessage,
  TaskPoolEntry,
  TaskRunContext,
} from "./types";
export { TaskLog } from "./types";
export { wrapTaskContext } from "./context";
export { defineDropTask } from "./define";

/**
 * The TaskHandler setups up two-way connections to web clients and manages the state for them
 * This allows long-running tasks (like game imports and such) to report progress, success and error states
 * easily without re-inventing the wheel every time.
 */
class TaskHandler {
  // registry of scheduled tasks to be created
  private taskCreators: Map<TaskGroup, () => Task> = new Map();

  // list of all currently running tasks
  private taskPool = new Map<string, TaskPoolEntry>();
  // list of all clients currently connected to tasks
  private clientRegistry = new Map<string, PeerImpl>();
  // task ID to set of client IDs watching it (includes remote tasks for horizontal scaling)
  private taskClients = new Map<string, Set<string>>();

  private dailyScheduledTasks: TaskGroup[] = [
    "cleanup:invitations",
    "cleanup:sessions",
    "check:update",
  ];
  private weeklyScheduledTasks: TaskGroup[] = ["cleanup:objects"];

  constructor() {
    this.saveScheduledTask(cleanupInvites);
    this.saveScheduledTask(cleanupSessions);
    this.saveScheduledTask(cleanupAuditLogs);
    this.saveScheduledTask(checkUpdate);
    this.saveScheduledTask(cleanupObjects);
    this.saveScheduledTask(checkIntegrity);
    this.saveScheduledTask(rebuildLaunchboxIndex);

    // Subscribe to cross-instance task updates
    subscribeToRealtimeUpdates(this.taskClients, this.clientRegistry);
  }

  /**
   * Saves scheduled task to the registry
   */
  private saveScheduledTask(task: DropTask) {
    this.taskCreators.set(task.taskGroup, task.build);
  }

  async create(iTask: Omit<Task, "id">, parentTask?: TaskRunContext) {
    const task: Task = { ...iTask, id: crypto.randomUUID() };
    if (this.hasTaskID(task.id))
      throw new Error("Task with ID already exists.");
    if (task.key && this.hasTaskKey(task.key))
      throw new Error("Task with key already exists");

    let updateCollectTimeout: NodeJS.Timeout | undefined;
    let updateCollectResolves: Array<(value: unknown) => void> = [];
    let logOffset: number = 0;

    // if taskgroup disallows concurrency
    if (!taskGroups[task.taskGroup].concurrency) {
      for (const existingTask of this.taskPool.values()) {
        if (existingTask.taskGroup === task.taskGroup) {
          logger.warn(
            `Task group ${task.taskGroup} does not allow concurrent tasks. Task ${task.id} will not be started.`,
          );
          throw new Error(
            `Task group ${task.taskGroup} does not allow concurrent tasks.`,
          );
        }
      }
    }

    const updateAllClients = (reset = false) =>
      new Promise((r) => {
        if (updateCollectTimeout) {
          updateCollectResolves.push(r);
          return;
        }
        updateCollectTimeout = setTimeout(() => {
          const taskEntry = this.taskPool.get(task.id);
          if (!taskEntry) return;

          const taskMessage: TaskMessage = {
            id: task.id,
            name: task.name,
            success: taskEntry.success,
            progress: taskEntry.progress,
            error: taskEntry.error,
            log: taskEntry.log.slice(logOffset),
            reset,
            actions: taskEntry.actions,
          };
          logOffset = taskEntry.log.length;

          for (const clientId of taskEntry.clients.keys()) {
            const client = this.clientRegistry.get(clientId);
            if (!client) continue;
            client.send(JSON.stringify(taskMessage));
          }

          // Publish to other instances via RealtimeBus
          publishTaskUpdate(task.id, taskEntry.taskGroup, taskMessage);

          updateCollectTimeout = undefined;

          for (const resolve of updateCollectResolves) {
            resolve(undefined);
          }
          r(undefined);
          updateCollectResolves = [];
        }, 100);
      });

    const taskPool = this.taskPool;

    // Custom writable stream to capture logs
    const logStream = new Writable({
      objectMode: true,
      write(chunk, encoding, callback) {
        try {
          const logObj = TaskLog(JSON.parse(chunk.toString()));
          if (logObj instanceof ArkErrors) {
            throw logObj;
          }
          const taskEntry = taskPool.get(task.id);
          if (taskEntry) {
            taskEntry.log.push(JSON.stringify(logObj));
            updateAllClients();
          }
        } catch (e) {
          logger.error(`Failed to parse log chunk: ${e}, ${chunk}`);
        }
        callback();
      },
    });

    // Use pino with the custom stream
    const taskLogger =
      parentTask?.logger ??
      pino(
        {
          timestamp: pino.stdTimeFunctions.isoTime,
          base: null,
          formatters: {
            level(label) {
              return {
                level: label,
              };
            },
          },
        },
        logStream,
      );

    const progress =
      parentTask?.progress ??
      ((progress: number) => {
        if (progress < 0 || progress > 100) {
          logger.error({ progress }, "Progress must be between 0 and 100");
          return;
        }
        const taskEntry = this.taskPool.get(task.id);
        if (!taskEntry) return;
        taskEntry.progress = progress;
        updateAllClients();
      });

    this.taskPool.set(task.id, {
      name: task.name,
      key: task.key,
      taskGroup: task.taskGroup,
      success: false,
      progress: 0,
      error: undefined,
      log: [],
      clients: new Map(),
      acls: task.acls,
      startTime: new Date().toISOString(),
      endTime: undefined,
      actions: task.initialActions ?? [],
    });

    await updateAllClients(true);

    const taskFunc = async () => {
      const taskEntry = this.taskPool.get(task.id);
      if (!taskEntry) throw new Error("No task entry");
      const addAction = (action: TaskActionLink) => {
        taskEntry.actions.push(action);
        updateAllClients();
      };

      try {
        await task.run({ progress, logger: taskLogger, addAction });
        taskEntry.success = true;
      } catch (error: unknown) {
        taskEntry.success = false;
        taskEntry.error = {
          title: "An error occurred",
          description: (error as string).toString(),
        };
      }

      taskEntry.endTime = new Date().toISOString();
      await updateAllClients();

      if (!parentTask) {
        for (const clientId of taskEntry.clients.keys()) {
          if (!this.clientRegistry.get(clientId)) continue;
          this.disconnect(clientId, task.id);
        }

        await prisma.task.create({
          data: {
            id: task.id,
            taskGroup: taskEntry.taskGroup,
            name: taskEntry.name,

            started: taskEntry.startTime,
            ended: taskEntry.endTime,

            success: taskEntry.success,
            progress: taskEntry.progress,
            log: taskEntry.log,

            acls: taskEntry.acls,
            actions: taskEntry.actions,

            ...(taskEntry.error ? { error: taskEntry.error } : undefined),
          },
        });
      }
      this.taskPool.delete(task.id);
    };

    const fnPromise = taskFunc();
    if (parentTask) await fnPromise;

    return task.id;
  }

  async connect(
    clientId: string,
    taskId: string,
    peer: PeerImpl,
    request: MinimumRequestObject,
  ) {
    const task =
      this.taskPool.get(taskId) ??
      (await prisma.task.findFirst({
        where: { id: taskId },
        orderBy: { started: "desc" },
      }));
    if (!task) {
      peer.send(
        `error/${taskId}/Unknown task/Drop couldn't find the task you're looking for.`,
      );
      return;
    }

    const allowed = await aclManager.hasACL(request, task.acls as GlobalACL[]);
    if (!allowed) {
      peer.send(
        `error/${taskId}/Unknown task/Drop couldn't find the task you're looking for.`,
      );
      return;
    }

    this.clientRegistry.set(clientId, peer);
    if ("clients" in task) {
      task.clients.set(clientId, true);
    }

    // Register for cross-instance updates (works for both local and remote tasks)
    if (!this.taskClients.has(taskId)) {
      this.taskClients.set(taskId, new Set());
    }
    this.taskClients.get(taskId)!.add(clientId);

    const catchupMessage: TaskMessage = {
      id: taskId,
      name: task.name,
      success: task.success,
      error: task.error as unknown as
        | { title: string; description: string }
        | undefined,
      log: task.log,
      progress: task.progress,
      actions: task.actions as TaskActionLink[],
    };
    peer.send(JSON.stringify(catchupMessage));
  }

  sendDisconnectEvent(id: string, taskId: string) {
    const client = this.clientRegistry.get(id);
    if (!client) return;
    client.send(`disconnect/${taskId}`);
  }

  disconnectAll(id: string) {
    for (const taskId of this.taskPool.keys()) {
      this.taskPool.get(taskId)?.clients.delete(id);
      this.sendDisconnectEvent(id, taskId);
    }

    // Clean up cross-instance task client registrations
    for (const [taskId, clientIds] of this.taskClients) {
      clientIds.delete(id);
      if (clientIds.size === 0) {
        this.taskClients.delete(taskId);
      }
    }

    this.clientRegistry.delete(id);
  }

  disconnect(id: string, taskId: string) {
    const task = this.taskPool.get(taskId);
    if (!task) return false;

    task.clients.delete(id);
    this.taskClients.get(taskId)?.delete(id);
    if (this.taskClients.get(taskId)?.size === 0) {
      this.taskClients.delete(taskId);
    }
    this.sendDisconnectEvent(id, taskId);

    const allClientIds = this.taskPool
      .values()
      .toArray()
      .map((e) => e.clients.keys().toArray())
      .flat();

    if (!allClientIds.includes(id)) {
      this.clientRegistry.delete(id);
    }

    return true;
  }

  runningTasks() {
    return this.taskPool
      .entries()
      .map(([id, value]) => ({ ...value, id, log: undefined }))
      .toArray();
  }

  /**
   * Get a full running task entry including logs.
   * Returns undefined if the task is not currently running.
   */
  getRunningTask(id: string) {
    const entry = this.taskPool.get(id);
    if (!entry) return undefined;
    return { ...entry, id };
  }

  hasTaskID(id: string) {
    return this.taskPool.has(id);
  }

  hasTaskKey(key: string) {
    return (
      this.taskPool.values().find((v) => v.key && v.key == key) != undefined
    );
  }

  dailyTasks() {
    return this.dailyScheduledTasks;
  }

  weeklyTasks() {
    return this.weeklyScheduledTasks;
  }

  async runTaskGroupByName(name: TaskGroup) {
    const taskConstructor = this.taskCreators.get(name);
    if (!taskConstructor) {
      logger.warn(`No task found for group ${name}`);
      return;
    }
    const task = taskConstructor();
    const id = await this.create(task);
    return id;
  }

  /**
   * Runs all daily tasks that are scheduled to run once a day.
   */
  async triggerDailyTasks() {
    for (const taskGroup of this.dailyScheduledTasks) {
      const mostRecent = await prisma.task.findFirst({
        where: {
          taskGroup,
        },
        orderBy: {
          ended: "desc",
        },
      });
      if (mostRecent) {
        const currentTime = Date.now();
        const lastRun = mostRecent.ended.getTime();
        const difference = currentTime - lastRun;
        if (difference < 1000 * 60 * 60 * 24) {
          continue;
        }
      }
      await this.runTaskGroupByName(taskGroup);
    }

    await this.triggerWeeklyTasks();
  }

  private async triggerWeeklyTasks() {
    for (const taskGroup of this.weeklyScheduledTasks) {
      const mostRecent = await prisma.task.findFirst({
        where: {
          taskGroup,
        },
        orderBy: {
          ended: "desc",
        },
      });
      if (mostRecent) {
        const currentTime = Date.now();
        const lastRun = mostRecent.ended.getTime();
        const difference = currentTime - lastRun;
        if (difference < 1000 * 60 * 60 * 24 * 7) {
          continue;
        }
      }
      await this.runTaskGroupByName(taskGroup);
    }
  }
}

export const taskHandler = new TaskHandler();
export default taskHandler;
