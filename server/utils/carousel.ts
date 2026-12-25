export function toggleCarouselSelection(
  selected: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

export function mergeCarouselImages(
  current: readonly string[],
  library: readonly string[],
  selected: ReadonlySet<string>,
): string[] {
  const merged = [...current];
  const seen = new Set(current);

  for (const id of library) {
    if (!selected.has(id) || seen.has(id)) continue;
    merged.push(id);
    seen.add(id);
  }

  return merged;
}
