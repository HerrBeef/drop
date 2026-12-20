import { logger } from "~/server/internal/logging";
import type { TaskRunContext } from "./types";

export function wrapTaskContext(
  context: TaskRunContext,
  options: { min: number; max: number; prefix: string },
): TaskRunContext {
  const child = context.logger.child({
    prefix: options.prefix,
  });

  return {
    ...context,
    progress(progress) {
      if (progress > 100 || progress < 0) {
        logger.warn("[wrapTaskContext] progress must be between 0 and 100");
      }

      const oldRange = 100;
      const newRange = options.max - options.min;
      const adjustedProgress = (progress * newRange) / oldRange + options.min;
      return context.progress(adjustedProgress);
    },
    logger: child,
  };
}
