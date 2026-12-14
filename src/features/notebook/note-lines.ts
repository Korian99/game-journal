import { normalizedTitle } from "@/lib/journal/duplicates";

/** The game name in a line of notes, without its bullet, number, or comments. */
export function noteGameTitle(line: string) {
  return line
    .trim()
    .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
    .split(/\s+[-–—]\s+|\s*\(/)[0]
    .trim()
    .slice(0, 100)
    .trim();
}

export type NoteLine = {
  text: string;
  /** Empty when the line has nothing to search. Stores need 2 characters. */
  title: string;
  inJournal: boolean;
};

export function readNoteLines(
  content: string,
  journalTitles: ReadonlySet<string>,
): NoteLine[] {
  return content.split("\n").map((text) => {
    const title = noteGameTitle(text);
    const name = normalizedTitle(title);
    return {
      text,
      title: name && title.length >= 2 ? title : "",
      inJournal:
        !!name &&
        (journalTitles.has(name) || journalTitles.has(normalizedTitle(text))),
    };
  });
}
