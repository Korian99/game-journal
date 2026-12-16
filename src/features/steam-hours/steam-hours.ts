import type { JournalEntry } from "@/lib/journal/journal-types";
import type { Offer } from "@/lib/types";
import type { SteamGame } from "./contracts";

export type SteamHoursRow = {
  entry: JournalEntry & { id: string };
  steamHours: number;
};
export type SteamHoursReview = {
  /** Playthroughs without hours. */
  missing: SteamHoursRow[];
  /** Playthroughs whose hours differ from Steam's. */
  different: SteamHoursRow[];
  /** Steam gives one total, so it cannot tell these playthroughs apart. */
  replayed: SteamHoursRow[];
  matching: number;
  /** Journal playthroughs whose game has no played time in the Steam account. */
  notFound: number;
};

const played = new Set(["playing", "completed", "paused", "abandoned", "remembered"]);

/** Steam counts time on a PC or a Steam Deck, not on other consoles. */
export function playedOnPc(device: string) {
  return device
    .split(/[;,/+]/)
    .some((name) => /^(?:pc|steam|steam\s*deck|deck)\b/i.test(name.trim()));
}

// The shared store parser also loads an HTML parser, which the browser does not need.
function steamAppId(offer: Offer) {
  if (offer.store !== "steam") return null;
  return /^https:\/\/store\.steampowered\.com\/app\/(\d+)(?:\/|$)/.exec(offer.url)?.[1] ?? null;
}

export function reviewSteamHours(
  entries: JournalEntry[],
  offers: Offer[],
  games: SteamGame[],
): SteamHoursReview {
  const steamHours = new Map(games.map((game) => [game.appId, game.hours]));
  const appIds = new Map<string, Set<string>>();
  for (const offer of offers) {
    const appId = steamAppId(offer);
    if (!appId) continue;
    const ids = appIds.get(offer.game_id) ?? new Set<string>();
    appIds.set(offer.game_id, ids.add(appId));
  }
  const playthroughs = new Map<string, number>();
  for (const entry of entries)
    if (entry.gameId && played.has(entry.status))
      playthroughs.set(entry.gameId, (playthroughs.get(entry.gameId) ?? 0) + 1);

  const review: SteamHoursReview = {
    missing: [],
    different: [],
    replayed: [],
    matching: 0,
    notFound: 0,
  };
  for (const entry of entries) {
    const { id, gameId } = entry;
    if (!id || !gameId || !played.has(entry.status) || !playedOnPc(entry.device))
      continue;
    const ids = appIds.get(gameId);
    if (!ids) continue;
    // A game can link several Steam pages, such as a demo; the main one has the most time.
    const total = Math.max(0, ...[...ids].map((appId) => steamHours.get(appId) ?? 0));
    if (!total) {
      review.notFound++;
      continue;
    }
    const row = { entry: { ...entry, id }, steamHours: total };
    if (entry.hours !== null && Math.abs(entry.hours - total) < 0.5)
      review.matching++;
    else if ((playthroughs.get(gameId) ?? 0) > 1) review.replayed.push(row);
    else if (entry.hours === null) review.missing.push(row);
    else review.different.push(row);
  }
  for (const rows of [review.missing, review.different, review.replayed])
    rows.sort((first, second) =>
      first.entry.title.localeCompare(second.entry.title, "es"),
    );
  return review;
}
