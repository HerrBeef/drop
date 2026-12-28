import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

import {
  formatKilobytes,
  useQueueState,
  useStatsState,
  useDownloadHistory,
} from "./downloads";

describe("formatKilobytes", () => {
  it("formats bytes below 1000 as K", () => {
    expect(formatKilobytes(0)).toBe("0.0 K");
    expect(formatKilobytes(500)).toBe("500.0 K");
    expect(formatKilobytes(999)).toBe("999.0 K");
  });

  it("formats thousands as M", () => {
    expect(formatKilobytes(1000)).toBe("1.0 M");
    expect(formatKilobytes(1500)).toBe("1.5 M");
    expect(formatKilobytes(999999)).toMatch(/M$/);
  });

  it("formats millions as G", () => {
    expect(formatKilobytes(1_000_000)).toBe("1.0 G");
    expect(formatKilobytes(2_500_000)).toBe("2.5 G");
  });

  it("formats billions as T", () => {
    expect(formatKilobytes(1_000_000_000)).toBe("1.0 T");
  });

  it("formats trillions as P", () => {
    expect(formatKilobytes(1_000_000_000_000)).toBe("1.0 P");
  });

  it("caps at P for very large values", () => {
    const result = formatKilobytes(1_000_000_000_000_000);
    expect(result).toMatch(/P$/);
    expect(result).toContain("1");
  });
});

describe("useQueueState", () => {
  beforeEach(() => resetMockState());

  it("returns default queue state", () => {
    const queue = useQueueState();
    expect(queue.value).toEqual({ queue: [], status: "Unknown" });
  });

  it("returns the same ref on subsequent calls", () => {
    const a = useQueueState();
    const b = useQueueState();
    expect(a).toBe(b);
  });
});

describe("useStatsState", () => {
  beforeEach(() => resetMockState());

  it("returns default stats state", () => {
    const stats = useStatsState();
    expect(stats.value).toEqual({ speed: 0, time: 0 });
  });
});

describe("useDownloadHistory", () => {
  beforeEach(() => resetMockState());

  it("returns empty array by default", () => {
    const history = useDownloadHistory();
    expect(history.value).toEqual([]);
  });
});
