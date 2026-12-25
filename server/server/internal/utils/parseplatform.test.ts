import { describe, it, expect } from "vitest";
import { parsePlatform } from "./parseplatform";
import { Platform } from "~/prisma/client/enums";

describe("parsePlatform", () => {
  it("parses 'linux' to Platform.Linux", () => {
    expect(parsePlatform("linux")).toBe(Platform.Linux);
  });

  it("parses 'Linux' (case-insensitive) to Platform.Linux", () => {
    expect(parsePlatform("Linux")).toBe(Platform.Linux);
  });

  it("parses 'LINUX' (uppercase) to Platform.Linux", () => {
    expect(parsePlatform("LINUX")).toBe(Platform.Linux);
  });

  it("parses 'windows' to Platform.Windows", () => {
    expect(parsePlatform("windows")).toBe(Platform.Windows);
  });

  it("parses 'Windows' (case-insensitive) to Platform.Windows", () => {
    expect(parsePlatform("Windows")).toBe(Platform.Windows);
  });

  it("parses 'mac' to Platform.macOS", () => {
    expect(parsePlatform("mac")).toBe(Platform.macOS);
  });

  it("parses 'macos' to Platform.macOS", () => {
    expect(parsePlatform("macos")).toBe(Platform.macOS);
  });

  it("parses 'macOS' (case-insensitive) to Platform.macOS", () => {
    expect(parsePlatform("macOS")).toBe(Platform.macOS);
  });

  it("parses 'android' to Platform.Android", () => {
    expect(parsePlatform("android")).toBe(Platform.Android);
  });

  it("parses 'Android' (case-insensitive) to Platform.Android", () => {
    expect(parsePlatform("Android")).toBe(Platform.Android);
  });

  it("parses 'ANDROID' (uppercase) to Platform.Android", () => {
    expect(parsePlatform("ANDROID")).toBe(Platform.Android);
  });

  it("returns undefined for unknown platform", () => {
    expect(parsePlatform("freebsd")).toBeUndefined();
  });

  it("returns undefined for empty string", () => {
    expect(parsePlatform("")).toBeUndefined();
  });
});
