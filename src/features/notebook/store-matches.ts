import { normalizedTitle } from "@/lib/journal/duplicates";
import type { StoreSearchResult } from "@/features/stores/store-search";

export type Store = StoreSearchResult["store"];
export const stores: readonly Store[] = ["steam", "nintendo"];

/** The store pages a note line can be added from, by store. */
export type StoreMatches = Partial<Record<Store, StoreSearchResult>>;

/**
 * The first result whose name is the noted name, ignoring case, accents,
 * punctuation and symbols such as ™. A longer or shorter name is not a match.
 */
export function exactStoreMatch(
  title: string,
  results: readonly StoreSearchResult[],
): StoreSearchResult | undefined {
  const name = normalizedTitle(title);
  if (!name) return undefined;
  return results.find((result) => normalizedTitle(result.title) === name);
}

export type SearchStore = (
  store: Store,
  title: string,
  signal: AbortSignal,
) => Promise<StoreSearchResult[]>;

/**
 * Searches both stores for noted games, a few at a time. A game whose stores
 * both answered is remembered until the page reloads; one with a failed store
 * is searched again the next time.
 */
export function createStoreMatchChecker(
  search: SearchStore,
  onChange: (matches: ReadonlyMap<string, StoreMatches>) => void,
  concurrency = 3,
) {
  const checked = new Map<string, StoreMatches>();
  const partial = new Map<string, StoreMatches>();
  const running = new Set<string>();
  const controller = new AbortController();

  function snapshot() {
    onChange(new Map([...partial, ...checked]));
  }

  async function lookup(title: string) {
    const key = normalizedTitle(title);
    const answers = await Promise.allSettled(
      stores.map((store) => search(store, title, controller.signal)),
    );
    if (controller.signal.aborted) return;
    const matches: StoreMatches = {};
    answers.forEach((answer, index) => {
      if (answer.status !== "fulfilled") return;
      const match = exactStoreMatch(title, answer.value);
      if (match) matches[stores[index]] = match;
    });
    if (answers.every((answer) => answer.status === "fulfilled")) {
      checked.set(key, matches);
      partial.delete(key);
    } else partial.set(key, matches);
    snapshot();
  }

  return {
    /** Searches the titles not checked yet. Titles in the same game count once. */
    async check(titles: readonly string[]) {
      const queue = new Map<string, string>();
      for (const title of titles) {
        const key = normalizedTitle(title);
        if (key && !checked.has(key) && !running.has(key) && !queue.has(key))
          queue.set(key, title);
      }
      for (const key of queue.keys()) running.add(key);
      const pending = [...queue.values()];
      async function worker() {
        while (pending.length && !controller.signal.aborted) {
          const title = pending.shift()!;
          try {
            await lookup(title);
          } finally {
            running.delete(normalizedTitle(title));
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(concurrency, pending.length) }, worker),
      );
    },
    stop() {
      controller.abort();
    },
  };
}
