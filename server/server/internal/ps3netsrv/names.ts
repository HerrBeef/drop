/**
 * Sanitizes a game name for use as an ISO filename on the ps3netsrv virtual
 * filesystem. Removes characters that are invalid in filenames on common
 * filesystems and trims trailing dots and spaces.
 */
export function sanitizeIsoName(name: string): string {
  const sanitized = name
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/[. ]+$/g, "")
    .trim();
  return sanitized.length > 0 ? sanitized : "game";
}

/**
 * Converts a stored launch command back into a plain file path.
 *
 * Launch commands auto-filled by the import wizard are shell-escaped with
 * backslash escapes (see shescape). Manually entered commands are usually
 * plain paths, which pass through unchanged. One layer of surrounding quotes
 * is removed.
 */
export function unescapeCommandPath(command: string): string {
  const trimmed = command.trim();

  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1);
  }

  let result = "";
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "\\" && i + 1 < trimmed.length) {
      result += trimmed[i + 1];
      i++;
    } else {
      result += ch;
    }
  }
  return result;
}
