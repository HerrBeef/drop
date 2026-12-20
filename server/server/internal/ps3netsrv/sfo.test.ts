import { describe, it, expect } from "vitest";
import { readSfoField } from "./sfo";
import { buildSfo } from "./test-fixtures";

describe("readSfoField", () => {
  it("reads a string field", () => {
    const sfo = buildSfo({ TITLE_ID: "BCES00104", TITLE: "Test Game" });
    expect(readSfoField(sfo, "TITLE_ID")).toBe("BCES00104");
    expect(readSfoField(sfo, "TITLE")).toBe("Test Game");
  });

  it("returns undefined for a missing field", () => {
    const sfo = buildSfo({ TITLE_ID: "BCES00104" });
    expect(readSfoField(sfo, "VERSION")).toBeUndefined();
  });

  it("returns undefined for a bad magic", () => {
    const sfo = buildSfo({ TITLE_ID: "BCES00104" });
    sfo.writeUInt32LE(0xdeadbeef, 0);
    expect(readSfoField(sfo, "TITLE_ID")).toBeUndefined();
  });

  it("returns undefined for a truncated buffer", () => {
    expect(readSfoField(Buffer.alloc(10), "TITLE_ID")).toBeUndefined();
    const sfo = buildSfo({ TITLE_ID: "BCES00104" });
    expect(
      readSfoField(sfo.subarray(0, sfo.length - 10), "TITLE_ID"),
    ).toBeUndefined();
  });
});
