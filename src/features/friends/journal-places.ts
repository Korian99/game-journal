import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";

const labels = {
  library: "En tu Biblioteca",
  wishlist: "En tu Lista de deseos",
  upcoming: "En tus Próximos",
};

/**
 * Where each game of the journal is, by title: the feed has no game id. It is
 * the title rule of the duplicate warning, so both say the same about a game.
 * A game that was played counts as Biblioteca even when it is also wished for.
 */
export function journalPlaces(records: Pick<JournalEntry, "title" | "status">[]) {
  const places = new Map<string, string>();
  for (const { title, status } of records) {
    const key = normalizedTitle(title);
    if (status !== "wishlist" && status !== "upcoming") places.set(key, labels.library);
    else if (!places.has(key)) places.set(key, labels[status]);
  }
  return {
    of: (title: string) => places.get(normalizedTitle(title)) ?? null,
  };
}
