// @ts-nocheck
import { describe, it, expect } from "vitest";
import { useFormatBytes, useFormatNumber } from "./format";

describe("useFormatBytes", () => {
  const format = useFormatBytes();

  it("formats bytes below 1 KiB as B", () => {
    expect(format(0)).toBe("0 B");
    expect(format(1)).toBe("1 B");
    expect(format(512)).toBe("512 B");
    expect(format(1023)).toBe("1,023 B");
  });

  it("formats bytes in KiB range", () => {
    expect(format(1024)).toBe("1.00 KiB");
    expect(format(1536)).toBe("1.50 KiB");
    expect(format(1024 * 1023)).toMatch(/KiB$/);
  });

  it("formats bytes in MiB range", () => {
    expect(format(1024 ** 2)).toBe("1.00 MiB");
    expect(format(1024 ** 2 * 1.5)).toBe("1.50 MiB");
    expect(format(1024 ** 2 * 1023)).toMatch(/MiB$/);
  });

  it("formats bytes in GiB range", () => {
    expect(format(1024 ** 3)).toBe("1.00 GiB");
    expect(format(1024 ** 3 * 2.5)).toBe("2.50 GiB");
    expect(format(1024 ** 3 * 1023)).toMatch(/GiB$/);
  });

  it("formats bytes in TiB range", () => {
    expect(format(1024 ** 4)).toBe("1.00 TiB");
    expect(format(1024 ** 4 * 3)).toBe("3.00 TiB");
  });

  it("handles very large values", () => {
    expect(format(1024 ** 5)).toMatch(/TiB$/);
  });
});

describe("useFormatNumber", () => {
  const format = useFormatNumber();

  it("formats integers with grouping", () => {
    expect(format(1000)).toBe("1,000");
    expect(format(1000000)).toBe("1,000,000");
  });

  it("formats small numbers without grouping", () => {
    expect(format(0)).toBe("0");
    expect(format(42)).toBe("42");
    expect(format(999)).toBe("999");
  });

  it("respects options", () => {
    expect(format(1234.5678, { maximumFractionDigits: 2 })).toBe("1,234.57");
    expect(format(0.5, { style: "percent" })).toBe("50%");
  });
});
