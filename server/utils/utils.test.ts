import { describe, it, expect } from "vitest";
import { getPercentage } from "./utils";

describe("getPercentage", () => {
  it("calculates a percentage", () => {
    expect(getPercentage(25, 100)).toBe(25);
    expect(getPercentage(1, 3)).toBeCloseTo(33.333, 2);
  });

  it("returns 0 when the total is 0", () => {
    expect(getPercentage(5, 0)).toBe(0);
  });

  it("returns 0 for NaN results", () => {
    expect(getPercentage(0, 0)).toBe(0);
  });

  it("handles values larger than the total", () => {
    expect(getPercentage(150, 100)).toBe(150);
  });
});
