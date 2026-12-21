import { describe, it, expect } from "vitest";
import { parseTaskLog } from "./parseTaskLog";

describe("parseTaskLog", () => {
  it("returns an empty log for undefined input", () => {
    expect(parseTaskLog(undefined)).toEqual({ msg: "", time: "", level: "" });
  });

  it("returns an empty log for an empty string", () => {
    expect(parseTaskLog("")).toEqual({ msg: "", time: "", level: "" });
  });

  it("parses a JSON log line", () => {
    const result = parseTaskLog(
      JSON.stringify({ msg: "hello", time: "12:00", level: "info" }),
    );

    expect(result).toEqual({ msg: "hello", time: "12:00", level: "info" });
  });

  it("maps numeric levels to labels", () => {
    const cases: Array<[number, string]> = [
      [100, "silent"],
      [60, "fatal"],
      [50, "error"],
      [40, "warn"],
      [30, "info"],
      [20, "debug"],
      [10, "trace"],
      [0, "off"],
    ];

    for (const [numeric, label] of cases) {
      const result = parseTaskLog(JSON.stringify({ level: numeric }));
      expect(result.level).toBe(label);
    }
  });

  it("leaves string levels untouched", () => {
    const result = parseTaskLog(JSON.stringify({ level: "info" }));
    expect(result.level).toBe("info");
  });

  it("preserves additional fields", () => {
    const result = parseTaskLog(
      JSON.stringify({ msg: "m", level: 30, taskId: "t1", extra: 42 }),
    );

    expect(result).toMatchObject({ msg: "m", level: "info", taskId: "t1" });
  });

  it("throws on invalid JSON", () => {
    expect(() => parseTaskLog("not json")).toThrow();
  });
});
