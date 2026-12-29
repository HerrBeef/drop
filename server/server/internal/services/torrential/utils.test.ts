import { describe, expect, it, vi } from "vitest";
import { DropBoundType } from "../../proto/torrential/proto/core_pb";
import { defineQueryProcessor } from "./utils";

describe("defineQueryProcessor", () => {
  it("returns the processor unchanged", () => {
    const processor = {
      queryType: DropBoundType.SERVER_GAMES_QUERY,
      run: vi.fn(),
    };

    expect(defineQueryProcessor(processor)).toBe(processor);
  });
});
