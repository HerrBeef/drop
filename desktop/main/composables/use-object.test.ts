import { describe, it, expect, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: vi.fn((id: string, protocol: string) => `mock://${protocol}/${id}`),
}));

import { useObject } from "./use-object";

describe("useObject", () => {
  it("converts an id to a file src with object protocol", () => {
    const result = useObject("abc123");
    expect(result).toBe("mock://object/abc123");
  });

  it("handles empty string id", () => {
    const result = useObject("");
    expect(result).toBe("mock://object/");
  });

  it("handles ids with special characters", () => {
    const result = useObject("path/to/object.png");
    expect(result).toBe("mock://object/path/to/object.png");
  });
});
