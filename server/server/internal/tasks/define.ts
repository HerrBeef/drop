import type { BuildTask, DropTask } from "./types";

export function defineDropTask(buildTask: BuildTask): DropTask {
  return {
    taskGroup: buildTask.taskGroup,
    build: () => ({
      id: buildTask.buildId(),
      taskGroup: buildTask.taskGroup,
      name: buildTask.name,
      run: buildTask.run,
      acls: buildTask.acls,
      initialActions: buildTask.initialActions ?? [],
    }),
  };
}
