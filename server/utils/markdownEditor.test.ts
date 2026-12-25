import { describe, expect, it } from "vitest";

import {
  getMarkdownHotkey,
  markdownLinkFromPaste,
  wrapMarkdownSelection,
  type MarkdownHotkeyEvent,
} from "./markdownEditor";

function keyEvent(
  key: string,
  modifiers: Partial<MarkdownHotkeyEvent> = {},
): MarkdownHotkeyEvent {
  return {
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...modifiers,
  };
}

describe("getMarkdownHotkey", () => {
  it("maps Ctrl and Cmd shortcuts to markdown formats", () => {
    expect(getMarkdownHotkey(keyEvent("b", { ctrlKey: true }))).toBe("bold");
    expect(getMarkdownHotkey(keyEvent("i", { metaKey: true }))).toBe("italic");
    expect(getMarkdownHotkey(keyEvent("k", { ctrlKey: true }))).toBe("link");
  });

  it("ignores unmodified and additionally modified keys", () => {
    expect(getMarkdownHotkey(keyEvent("b"))).toBeUndefined();
    expect(
      getMarkdownHotkey(keyEvent("b", { ctrlKey: true, altKey: true })),
    ).toBeUndefined();
    expect(
      getMarkdownHotkey(keyEvent("b", { ctrlKey: true, shiftKey: true })),
    ).toBeUndefined();
    expect(getMarkdownHotkey(keyEvent("x", { ctrlKey: true }))).toBeUndefined();
  });
});

describe("wrapMarkdownSelection", () => {
  it("wraps selected text and preserves its selection", () => {
    expect(
      wrapMarkdownSelection("hello world", 6, 11, "**", "**", "bold"),
    ).toEqual({
      text: "hello **world**",
      selectionStart: 8,
      selectionEnd: 13,
    });
  });

  it("inserts and selects a placeholder for an empty selection", () => {
    expect(
      wrapMarkdownSelection("hello ", 6, 6, "**", "**", "bold text"),
    ).toEqual({
      text: "hello **bold text**",
      selectionStart: 8,
      selectionEnd: 17,
    });
  });
});

describe("markdownLinkFromPaste", () => {
  it("converts an HTTP URL pasted over selected text", () => {
    expect(
      markdownLinkFromPaste(
        "show example now",
        5,
        12,
        "  https://example.com  ",
      ),
    ).toEqual({
      text: "show [example](https://example.com) now",
      selectionStart: 35,
      selectionEnd: 35,
    });
  });

  it("leaves normal paste behavior unchanged without a selection", () => {
    expect(
      markdownLinkFromPaste("example", 0, 0, "https://example.com"),
    ).toBeUndefined();
  });

  it("rejects invalid and non-HTTP URLs", () => {
    expect(markdownLinkFromPaste("example", 0, 7, "not a url")).toBeUndefined();
    expect(
      markdownLinkFromPaste("example", 0, 7, "javascript:alert(1)"),
    ).toBeUndefined();
  });
});
