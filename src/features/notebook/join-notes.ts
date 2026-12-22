/**
 * The lines another device saved since this draft was started. Lines the draft
 * already has, or that were in the text it started from, are left out: those
 * were kept, or removed here on purpose.
 */
export function linesAddedElsewhere(saved: string, draft: string, base: string) {
  const known = new Set(`${draft}\n${base}`.split("\n").map((line) => line.trim()));
  return saved
    .split("\n")
    .filter((line) => line.trim() && !known.has(line.trim()));
}

export function joinNotes(draft: string, lines: string[]) {
  const separator = !draft || draft.endsWith("\n") ? "" : "\n";
  return draft + separator + lines.join("\n");
}
