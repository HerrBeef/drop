import { describe, it, expect } from "vitest";
import { sum, lastItem } from "./array";

describe("sum", () => {
  it("adds up an array of numbers", () => {
    expect(sum([1, 2, 3, 4])).toBe(10);
  });

  it("returns 0 for an empty array", () => {
    expect(sum([])).toBe(0);
  });

  it("handles negative numbers", () => {
    expect(sum([5, -3, -1])).toBe(1);
  });
});

describe("lastItem", () => {
  it("returns the last element", () => {
    expect(lastItem([1, 2, 3])).toBe(3);
  });

  it("returns undefined for an empty array", () => {
    expect(lastItem([])).toBeUndefined();
  });

  it("works with non-number types", () => {
    expect(lastItem(["a", "b"])).toBe("b");
  });
});
