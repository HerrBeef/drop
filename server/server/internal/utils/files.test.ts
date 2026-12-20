import { describe, it, expect, beforeEach, vi } from "vitest";
import { fsStats, getFolderSize } from "./files";

const mocks = vi.hoisted(() => ({
  statfsSync: vi.fn(),
  readdirSync: vi.fn(),
  statSync: vi.fn(),
}));

vi.mock("node:fs", () => ({
  default: {
    statfsSync: mocks.statfsSync,
    readdirSync: mocks.readdirSync,
    statSync: mocks.statSync,
  },
}));

const mockStatfsSync = mocks.statfsSync;
const mockReaddirSync = mocks.readdirSync;
const mockStatSync = mocks.statSync;

describe("fsStats", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calculates free and total space from statfs", () => {
    mockStatfsSync.mockReturnValue({
      bavail: 500,
      bsize: 4096,
      blocks: 1000,
    });
    const result = fsStats("/some/path");
    expect(mockStatfsSync).toHaveBeenCalledWith("/some/path");
    expect(result.freeSpace).toBe(500 * 4096);
    expect(result.totalSpace).toBe(1000 * 4096);
  });
});

describe("getFolderSize", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 0 for an empty folder", () => {
    mockReaddirSync.mockReturnValue([]);
    expect(getFolderSize("/empty")).toBe(0);
  });

  it("sums file sizes in a flat folder", () => {
    mockReaddirSync.mockReturnValue([
      { name: "a.bin", isDirectory: () => false, isFile: () => true },
      { name: "b.bin", isDirectory: () => false, isFile: () => true },
    ]);
    mockStatSync.mockImplementation((path: string) => ({
      size: path.endsWith("a.bin") ? 100 : 200,
    }));
    expect(getFolderSize("/flat")).toBe(300);
  });

  it("recursively sums nested folders", () => {
    mockReaddirSync.mockImplementation((path: string) => {
      if (path === "/root") {
        return [
          { name: "file.bin", isDirectory: () => false, isFile: () => true },
          { name: "sub", isDirectory: () => true, isFile: () => false },
        ];
      }
      return [
        { name: "nested.bin", isDirectory: () => false, isFile: () => true },
      ];
    });
    mockStatSync.mockImplementation((path: string) => ({
      size: path.includes("nested") ? 50 : 10,
    }));
    expect(getFolderSize("/root")).toBe(60);
  });

  it("ignores non-file non-directory entries", () => {
    mockReaddirSync.mockReturnValue([
      { name: "link", isDirectory: () => false, isFile: () => false },
    ]);
    expect(getFolderSize("/root")).toBe(0);
  });
});
