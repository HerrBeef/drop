import { beforeEach, describe, expect, it, vi } from "vitest";
import { wrapTaskContext } from "./context";
import type { TaskRunContext } from "./types";

const mocks = vi.hoisted(() => ({
  warn: vi.fn(),
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

function makeContext() {
  const childLogger = { info: vi.fn() };
  const parentLogger = { child: vi.fn(() => childLogger) };
  const context = {
    progress: vi.fn(),
    logger: parentLogger,
    addAction: vi.fn(),
  } as unknown as TaskRunContext;
  return { context, childLogger, parentLogger };
}

describe("wrapTaskContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a child logger and preserves actions", () => {
    const { context, childLogger, parentLogger } = makeContext();

    const wrapped = wrapTaskContext(context, {
      min: 20,
      max: 60,
      prefix: "chunk",
    });

    expect(parentLogger.child).toHaveBeenCalledWith({ prefix: "chunk" });
    expect(wrapped.logger).toBe(childLogger);
    expect(wrapped.addAction).toBe(context.addAction);
  });

  it.each([
    [0, 20],
    [50, 40],
    [100, 60],
  ])("maps progress %i into the configured range", (progress, expected) => {
    const { context } = makeContext();
    const wrapped = wrapTaskContext(context, {
      min: 20,
      max: 60,
      prefix: "chunk",
    });

    wrapped.progress(progress);

    expect(context.progress).toHaveBeenCalledWith(expected);
  });

  it("warns but still forwards out-of-range progress", () => {
    const { context } = makeContext();
    const wrapped = wrapTaskContext(context, {
      min: 0,
      max: 50,
      prefix: "chunk",
    });

    wrapped.progress(-10);
    wrapped.progress(110);

    expect(mocks.warn).toHaveBeenCalledTimes(2);
    expect(context.progress).toHaveBeenNthCalledWith(1, -5);
    expect(context.progress).toHaveBeenNthCalledWith(2, 55);
  });
});
