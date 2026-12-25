export type MarkdownFormat = "bold" | "italic" | "link";

export interface MarkdownEdit {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

export type MarkdownHotkeyEvent = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
>;

export function getMarkdownHotkey(
  event: MarkdownHotkeyEvent,
): MarkdownFormat | undefined {
  if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey) {
    return undefined;
  }

  switch (event.key.toLowerCase()) {
    case "b":
      return "bold";
    case "i":
      return "italic";
    case "k":
      return "link";
    default:
      return undefined;
  }
}

export function wrapMarkdownSelection(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string,
  suffix: string,
  placeholder: string,
): MarkdownEdit {
  const replacement = text.slice(selectionStart, selectionEnd) || placeholder;
  const newSelectionStart = selectionStart + prefix.length;

  return {
    text:
      text.slice(0, selectionStart) +
      prefix +
      replacement +
      suffix +
      text.slice(selectionEnd),
    selectionStart: newSelectionStart,
    selectionEnd: newSelectionStart + replacement.length,
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function markdownLinkFromPaste(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  clipboard: string,
): MarkdownEdit | undefined {
  const selectedText = text.slice(selectionStart, selectionEnd);
  const url = clipboard.trim();
  if (!selectedText || !isHttpUrl(url)) return undefined;

  const link = `[${selectedText}](${url})`;
  const newSelectionStart = selectionStart + link.length;
  return {
    text: text.slice(0, selectionStart) + link + text.slice(selectionEnd),
    selectionStart: newSelectionStart,
    selectionEnd: newSelectionStart,
  };
}
