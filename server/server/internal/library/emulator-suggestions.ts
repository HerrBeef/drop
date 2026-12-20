/**
 * Matches an emulator suggestion against a file of an unimported version.
 *
 * Suggestions starting with "." keep the original behavior: they are compared
 * against the lowercased file extension (e.g. ".iso"). Any other suggestion is
 * treated as a path suffix and matched case-insensitively against the whole
 * relative file path on a path-segment boundary, which allows detecting
 * folder-based dumps such as PS3 disc dumps via "ps3_game/usrdir/eboot.bin".
 */
export function matchEmulatorSuggestion(
  suggestion: string,
  filename: string,
  ext: string,
): boolean {
  if (suggestion.startsWith(".")) {
    return suggestion === ext;
  }

  const normalizedSuggestion = suggestion
    .replaceAll("\\", "/")
    .toLowerCase()
    .replace(/^\/+|\/+$/g, "");
  if (normalizedSuggestion.length === 0) return false;

  const normalizedPath = filename.replaceAll("\\", "/").toLowerCase();

  return (
    normalizedPath === normalizedSuggestion ||
    normalizedPath.endsWith(`/${normalizedSuggestion}`)
  );
}
