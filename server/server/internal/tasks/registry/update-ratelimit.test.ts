import { describe, it, expect, beforeEach, vi } from "vitest";
import prisma from "../../db/database";
import { checkUpdateRateLimit } from "./update-ratelimit";

vi.mock("../../db/database", () => ({
  default: {
    task: {
      findMany: vi.fn(),
    },
  },
}));

const mockFindMany = prisma.task.findMany as ReturnType<typeof vi.fn>;

function makeTask(
  success: boolean,
  hoursAgo: number,
): { success: boolean; started: Date; ended: Date } {
  const ended = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
  const started = new Date(ended.getTime() - 5000);
  return { success, started, ended };
}

describe("checkUpdateRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows check when no previous tasks exist", async () => {
    mockFindMany.mockResolvedValue([]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(true);
    expect(result.consecutiveFailures).toBe(0);
  });

  it("allows check when most recent task succeeded", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(true, 1),
      makeTask(false, 2),
      makeTask(false, 3),
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(true);
    expect(result.consecutiveFailures).toBe(0);
  });

  it("blocks check after 1 failure within 1 hour backoff", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(false, 0.5), // 30 minutes ago
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(false);
    expect(result.consecutiveFailures).toBe(1);
    expect(result.reason).toContain("Rate limited");
    expect(result.nextAllowedAt).toBeDefined();
  });

  it("allows check after 1 failure when backoff period has elapsed", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(false, 2), // 2 hours ago (backoff is 1 hour)
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(true);
    expect(result.consecutiveFailures).toBe(1);
  });

  it("blocks check after 2 consecutive failures within 2 hour backoff", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(false, 1), // 1 hour ago
      makeTask(false, 3), // 3 hours ago
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(false);
    expect(result.consecutiveFailures).toBe(2);
  });

  it("allows check after 2 failures when 2+ hours have elapsed", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(false, 3), // 3 hours ago (backoff is 2 hours)
      makeTask(false, 5),
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(true);
    expect(result.consecutiveFailures).toBe(2);
  });

  it("caps backoff at 24 hours for many consecutive failures", async () => {
    // 10 consecutive failures, most recent 23 hours ago
    // Backoff would be 2^9 * 1h = 512h, capped at 24h
    // 23h < 24h, so still blocked
    const tasks = Array.from({ length: 10 }, (_, i) => makeTask(false, 23 + i));
    mockFindMany.mockResolvedValue(tasks);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(false);
    expect(result.consecutiveFailures).toBe(10);
  });

  it("allows check after 24+ hours even with many failures", async () => {
    const tasks = Array.from({ length: 10 }, (_, i) => makeTask(false, 25 + i));
    mockFindMany.mockResolvedValue(tasks);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(true);
    expect(result.consecutiveFailures).toBe(10);
  });

  it("counts only consecutive failures, stops at first success", async () => {
    mockFindMany.mockResolvedValue([
      makeTask(false, 0.5), // Most recent: failure
      makeTask(false, 1),
      makeTask(true, 2), // Success breaks the chain
      makeTask(false, 3),
      makeTask(false, 4),
    ]);

    const result = await checkUpdateRateLimit();

    expect(result.consecutiveFailures).toBe(2);
    expect(result.allowed).toBe(false); // 2 failures = 2h backoff, only 0.5h elapsed
  });

  it("handles tasks where ended equals started (crash mid-task)", async () => {
    const now = new Date();
    const task = {
      success: false,
      started: new Date(now.getTime() - 30 * 60 * 1000),
      ended: new Date(now.getTime() - 30 * 60 * 1000),
    };
    mockFindMany.mockResolvedValue([task]);

    const result = await checkUpdateRateLimit();

    expect(result.allowed).toBe(false);
    expect(result.consecutiveFailures).toBe(1);
  });
});
