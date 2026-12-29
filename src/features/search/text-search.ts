import type { PlaySession } from "@/features/sessions/play-sessions";
import { sessionDayLabel, sortSessions } from "@/features/sessions/play-sessions";
import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";

/** Shorter searches would match nearly every text. */
export const minTextQuery = 3;
/** About two lines of the search panel. */
const excerptLength = 150;
const beforeMatch = 50;

/** Something the person wrote about a game. */
export type WrittenText = {
  key: string;
  entry: JournalEntry;
  /** "Por qué", "Sesión del 14 dic"… */
  where: string;
  session: boolean;
  text: string;
  /** The text as it is compared: no accents, capitals or punctuation. */
  plain: string;
};

const writtenFields = [
  ["reason", "Por qué"],
  ["impression", "Impresiones"],
  ["review_details", "Comentarios adicionales"],
] as const;

/** Everything written in the journal, by game and in the order it is shown. */
export function writtenTexts(records: JournalEntry[], sessions: PlaySession[]): WrittenText[] {
  const byEntry = new Map<string, PlaySession[]>();
  for (const session of sortSessions(sessions)) {
    const own = byEntry.get(session.entry_id);
    if (own) own.push(session);
    else byEntry.set(session.entry_id, [session]);
  }
  return records
    .filter((entry) => entry.id)
    .sort((a, b) => a.title.localeCompare(b.title, "es"))
    .flatMap((entry) => [
      ...writtenFields.map(([field, where]) => ({
        key: `${entry.id}:${field}`,
        where,
        session: false,
        text: entry[field],
      })),
      ...(byEntry.get(entry.id!) ?? []).map((session) => ({
        key: session.id,
        where: `Sesión del ${sessionDayLabel(session.played_on)}`,
        session: true,
        text: session.note,
      })),
    ].map((written) => ({ ...written, entry, plain: normalizedTitle(written.text) })))
    .filter(({ plain }) => plain);
}

/** The texts that contain every word of the search. */
export function searchTexts(texts: WrittenText[], query: string) {
  const needle = normalizedTitle(query);
  if (needle.length < minTextQuery) return [];
  const words = needle.split(" ");
  return texts.filter(({ plain }) => words.every((word) => plain.includes(word)));
}

export type ExcerptPart = { text: string; match: boolean };

/** The part of a text around the first match, with every match marked. */
export function excerpt(text: string, query: string): ExcerptPart[] {
  // Longest first, so "zeldas" is not marked only as "zelda".
  const words = normalizedTitle(query).split(" ").filter(Boolean).sort((a, b) => b.length - a.length);
  // Compared without accents; `origin` says which character each letter came from.
  let plain = "";
  const origin: number[] = [];
  let index = 0;
  for (const char of text) {
    const letters = normalizedTitle(char) || " ";
    // A loose accent belongs to the letter before it.
    if (!/^\p{M}$/u.test(char)) {
      plain += letters;
      for (let n = 0; n < letters.length; n++) origin.push(index);
    }
    index += char.length;
  }
  origin.push(text.length);

  const matches: [number, number][] = [];
  for (let at = 0; at < plain.length; ) {
    const word = words.find((word) => plain.startsWith(word, at));
    if (word) matches.push([origin[at], origin[at + word.length]]);
    at += word?.length ?? 1;
  }

  const [first, firstEnd] = matches[0] ?? [0, 0];
  let start = 0;
  let end = text.length;
  if (text.length > excerptLength) {
    if (first > beforeMatch) {
      // From the start of a word, when there is one before the match.
      const space = text.slice(0, first).search(new RegExp(`\\s(?=.{0,${beforeMatch}}$)`, "s"));
      start = space < 0 ? first : space + 1;
    }
    const limit = start + excerptLength;
    if (limit < text.length) {
      const space = text.lastIndexOf(" ", limit);
      end = space >= firstEnd ? space : Math.max(limit, firstEnd);
    }
  }

  const parts: ExcerptPart[] = [];
  const add = (from: number, to: number, match: boolean) => {
    if (to > from) parts.push({ text: text.slice(from, to).replace(/\s+/g, " "), match });
  };
  let done = start;
  for (const [from, to] of matches) {
    if (from < start || to > end) continue;
    add(done, from, false);
    add(from, to, true);
    done = to;
  }
  add(done, end, false);
  if (start > 0) parts.unshift({ text: "…", match: false });
  if (end < text.length) parts.push({ text: "…", match: false });
  return parts;
}
