import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { FriendScore } from "./friends";

/** The games of your journal you played, found by title like in journalPlaces. */
export function playedGames(records: JournalEntry[]) {
  const games = new Map<string, JournalEntry>();
  for (const entry of records) {
    const key = normalizedTitle(entry.title);
    if (entry.status !== "wishlist" && entry.status !== "upcoming" && !games.has(key)) games.set(key, entry);
  }
  return { of: (title: string) => games.get(normalizedTitle(title)) };
}

/** Each friend's scored games: first the ones you played too, then the rest. */
export function playedFirst(scores: FriendScore[], played: ReturnType<typeof playedGames>) {
  const byFriend = new Map<string, FriendScore[]>();
  const both = scores.filter(({ title }) => played.of(title));
  const rest = scores.filter(({ title }) => !played.of(title));
  for (const score of [...both, ...rest]) {
    const games = byFriend.get(score.friendId);
    if (games) games.push(score);
    else byFriend.set(score.friendId, [score]);
  }
  return byFriend;
}
