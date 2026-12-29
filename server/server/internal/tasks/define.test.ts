import { describe, expect, it, vi } from "vitest";
import { defineDropTask } from "./define";
import type { BuildTask } from "./types";

function makeBuildTask(overrides: Partial<BuildTask> = {}): BuildTask {
  return {
    buildId: vi.fn(() => "task-id"),
    taskGroup: "import:game",
    name: "Import game",
    run: vi.fn(),
    acls: ["user:read"],
    ...overrides,
  };
}

describe("defineDropTask", () => {
  it("builds tasks with fresh IDs and default actions", () => {
    const buildTask = makeBuildTask();
    const dropTask = defineDropTask(buildTask);

    const first = dropTask.build();
    const second = dropTask.build();

    expect(dropTask.taskGroup).toBe("import:game");
    expect(buildTask.buildId).toHaveBeenCalledTimes(2);
    expect(first).toMatchObject({
      id: "task-id",
      taskGroup: "import:game",
      name: "Import game",
      acls: ["user:read"],
      initialActions: [],
    });
    expect(first.run).toBe(buildTask.run);
    expect(second.id).toBe("task-id");
  });

  it("preserves initial actions", () => {
    const dropTask = defineDropTask(
      makeBuildTask({ initialActions: ["game:view", "library:view"] }),
    );

    expect(dropTask.build().initialActions).toEqual([
      "game:view",
      "library:view",
    ]);
  });
});
