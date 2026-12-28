import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

describe("useProtonPaths", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMockState();
    mocks.invoke.mockClear();
  });

  it("fetches proton paths on first call", async () => {
    const { useProtonPaths } = await import("./proton");
    const mockPaths = {
      autodiscovered: [{ path: "/usr/bin/proton", name: "Proton" }],
      custom: [],
      default: "/usr/bin/proton",
    };
    mocks.invoke.mockResolvedValue(mockPaths);

    const result = await useProtonPaths();
    expect(mocks.invoke).toHaveBeenCalledWith("fetch_proton_paths");
    expect(result.data.value).toEqual(mockPaths);
  });

  it("returns cached paths on subsequent calls without re-fetching", async () => {
    const { useProtonPaths } = await import("./proton");
    const mockPaths = {
      autodiscovered: [{ path: "/usr/bin/proton", name: "Proton" }],
      custom: [],
    };
    mocks.invoke.mockResolvedValue(mockPaths);

    await useProtonPaths();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);

    const result = await useProtonPaths();
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(result.data.value).toEqual(mockPaths);
  });

  it("refresh function re-fetches paths", async () => {
    const { useProtonPaths } = await import("./proton");
    const initial = { autodiscovered: [], custom: [] };
    const updated = {
      autodiscovered: [{ path: "/new/proton", name: "New Proton" }],
      custom: [],
    };
    mocks.invoke
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(updated);

    const result = await useProtonPaths();
    expect(result.data.value).toEqual(initial);

    await result.refresh();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
    expect(result.data.value).toEqual(updated);
  });

  it("propagates invoke errors", async () => {
    const { useProtonPaths } = await import("./proton");
    mocks.invoke.mockRejectedValue(new Error("Tauri error"));
    await expect(useProtonPaths()).rejects.toThrow("Tauri error");
  });
});
