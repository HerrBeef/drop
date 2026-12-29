import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pino: vi.fn(),
  pinoPretty: vi.fn(),
}));

vi.mock("pino", () => ({ default: mocks.pino }));
vi.mock("pino-pretty", () => ({ default: mocks.pinoPretty }));

describe("logging", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.pino.mockReturnValue({ info: vi.fn() });
  });

  it("configures pino with the pretty transport", async () => {
    const { logger } = await import("./index");

    expect(mocks.pinoPretty).toHaveBeenCalledTimes(1);
    expect(mocks.pino).toHaveBeenCalledWith({
      transport: {
        target: "pino-pretty",
        options: { colorize: true },
      },
    });
    expect(logger).toEqual({ info: expect.any(Function) });
  });
});
