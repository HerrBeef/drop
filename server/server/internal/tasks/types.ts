import type { GlobalACL } from "../acls";
import type { TaskGroup } from "./group";
import { type } from "arktype";
import type { logger } from "~/server/internal/logging";

export type TaskActionLink = `${string}:${string}`;

// a task that has been run
export type FinishedTask = {
  success: boolean;
  progress: number;
  key: string | undefined;
  log: string[];
  error: { title: string; description: string } | undefined;
  name: string;
  taskGroup: TaskGroup;
  acls: string[];
  actions: TaskActionLink[];

  // ISO timestamp of when the task started
  startTime: string;
  // ISO timestamp of when the task ended
  endTime: string | undefined;
};

// a currently running task in the pool
export type TaskPoolEntry = FinishedTask & {
  clients: Map<string, boolean>;
};

export type TaskRunContext = {
  progress: (progress: number) => void;
  logger: typeof logger;
  addAction: (link: TaskActionLink) => void;
};

export interface Task {
  id: string;
  key?: string;
  taskGroup: TaskGroup;
  name: string;
  run: (context: TaskRunContext) => Promise<void>;
  acls: GlobalACL[];
  initialActions?: TaskActionLink[];
}

export type TaskMessage = {
  id: string;
  name: string;
  success: boolean;
  progress: number;
  error: null | undefined | { title: string; description: string };
  log: string[];
  reset?: boolean;
  actions: TaskActionLink[];
};

export type PeerImpl = {
  send: (message: string) => void;
  close: () => void;
};

export interface BuildTask {
  buildId: () => string;
  taskGroup: TaskGroup;
  name: string;
  run: (context: TaskRunContext) => Promise<void>;
  acls: GlobalACL[];
  initialActions?: TaskActionLink[];
}

export interface DropTask {
  taskGroup: TaskGroup;
  build: () => Task;
}

export const TaskLog = type({
  time: "string",
  msg: "string",
  level: "string",
  prefix: "string?",
});
