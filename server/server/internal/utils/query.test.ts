import { describe, it, expect } from "vitest";
import { queryParamBuilder } from "./query";

describe("queryParamBuilder", () => {
  it("builds query string from single param", () => {
    const result = queryParamBuilder({ foo: "bar" });
    expect(result).toBe("foo=bar");
  });

  it("builds query string from multiple params", () => {
    const result = queryParamBuilder({ foo: "bar", baz: "qux" });
    expect(result).toBe("foo=bar&baz=qux");
  });

  it("filters out undefined values", () => {
    const result = queryParamBuilder({
      foo: "bar",
      skip: undefined,
      baz: "qux",
    });
    expect(result).toBe("foo=bar&baz=qux");
  });

  it("returns empty string for empty input", () => {
    const result = queryParamBuilder({});
    expect(result).toBe("");
  });

  it("returns empty string when all values are undefined", () => {
    const result = queryParamBuilder({ a: undefined, b: undefined });
    expect(result).toBe("");
  });

  it("URL-encodes special characters in values", () => {
    const result = queryParamBuilder({ q: "hello world&foo=bar" });
    expect(result).toBe("q=hello%20world%26foo%3Dbar");
  });

  it("does not URL-encode keys (only values are encoded)", () => {
    const result = queryParamBuilder({ "my key": "value" });
    expect(result).toBe("my key=value");
  });

  it("handles empty string values", () => {
    const result = queryParamBuilder({ foo: "" });
    expect(result).toBe("foo=");
  });
});
