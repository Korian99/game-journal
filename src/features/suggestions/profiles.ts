import {
  estimateHours,
  type EstimateTarget,
} from "@/features/statistics/statistics";
import { dateOrder } from "@/lib/dates";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { GameSuggestion } from "./suggestions";

export const suggestionProfiles = {
  priority: { label: "Por prioridad", order: "Prioridad → Hype → nombre" },
  alternate: {
    label: "Alternar duración",
    order: "Duración que toca → Prioridad → Hype",
  },
  short: { label: "Algo corto", order: "Prioridad → Hype → nombre" },
  resume: { label: "Retomar en pausa", order: "Lo empezado más reciente" },
  surprise: { label: "Sorpresa", order: "Al azar" },
} as const;
export type SuggestionProfile = keyof typeof suggestionProfiles;
export function isSuggestionProfile(
  value: string | null,
): value is SuggestionProfile {
  return value !== null && Object.hasOwn(suggestionProfiles, value);
}

export const gameLengths = {
  short: "Corto",
  medium: "Medio",
  long: "Largo",
} as const;
export type GameLength = keyof typeof gameLengths;

/** Less than 10 hours is short, 10 to 25 is medium and more than 25 is long. */
export function gameLength(hours: number | null): GameLength | null {
  if (hours === null) return null;
  return hours < 10 ? "short" : hours <= 25 ? "medium" : "long";
}

export type PlayedGame = { id: string; title: string; length: GameLength };

/**
 * The games being played or finished, latest first. A finished game without an
 * estimate counts by the hours it took. Games without a date or a length are left out.
 */
export function playedLengths(
  records: JournalEntry[],
  target: EstimateTarget,
): PlayedGame[] {
  return records
    .flatMap((entry) => {
      if (entry.status !== "playing" && entry.status !== "completed") return [];
      const playing = entry.status === "playing",
        date =
          (playing ? undefined : dateOrder(entry.finished)) ??
          dateOrder(entry.started);
      const length = gameLength(
        estimateHours(entry.estimated, target) ??
          (playing ? null : entry.hours),
      );
      if (length === null || (date === undefined && !playing)) return [];
      const id = entry.id ?? entry.sourceKey;
      return [{ id, title: entry.title, length, playing, date: date ?? 0 }];
    })
    .sort(
      (a, b) =>
        Number(b.playing) - Number(a.playing) ||
        b.date - a.date ||
        a.id.localeCompare(b.id),
    )
    .map(({ id, title, length }) => ({ id, title, length }));
}

/**
 * The next games, each of the length that has gone longest without being played.
 * `items` come in order of preference. A length with no games left is skipped.
 */
export function alternateLengths(
  items: GameSuggestion[],
  played: PlayedGame[],
  count = 5,
): { due: GameLength; queue: GameSuggestion[] } {
  // Longest unplayed first; lengths never played keep this order.
  const turns = (["short", "long", "medium"] as GameLength[])
    .map((length) => {
      const index = played.findIndex((game) => game.length === length);
      return { length, ago: index < 0 ? Infinity : index };
    })
    .sort((a, b) => (a.ago === b.ago ? 0 : b.ago - a.ago))
    .map(({ length }) => length);
  const due = turns[0];
  const left = new Map(
    turns.map((length) => [
      length,
      items.filter((item) => gameLength(item.estimatedHours) === length),
    ]),
  );
  const queue: GameSuggestion[] = [];
  while (queue.length < count) {
    const index = turns.findIndex((length) => left.get(length)!.length > 0);
    if (index < 0) break;
    const [length] = turns.splice(index, 1);
    queue.push(left.get(length)!.shift()!);
    turns.push(length);
  }
  return { due, queue };
}

/** An order that looks random but stays the same for the same seed. */
export function shuffled(items: GameSuggestion[], seed: string) {
  const rank = (item: GameSuggestion) => {
    let hash = 2166136261;
    for (const character of seed + (item.entry.id ?? item.entry.sourceKey))
      hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    hash = Math.imul(hash ^ (hash >>> 16), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
    return (hash ^ (hash >>> 16)) >>> 0;
  };
  return items
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}
