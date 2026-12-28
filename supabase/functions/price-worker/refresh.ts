export type Offer = {
  id: string;
  url: string;
  store: string;
  product: string;
  region: string;
  checked_at: string | null;
};
type Quote = { price: number | null };

/** The store answered that it doesn't want more requests. */
export class StoreRefusal extends Error {
  constructor(public status: number) {
    super("Tienda respondió " + status);
  }
}
/** Fails unless the store sent the page. */
export function checkStoreResponse(status: number) {
  if (status === 429 || status === 403) throw new StoreRefusal(status);
  if (status < 200 || status > 299) throw Error("Tienda respondió " + status);
}

export const pageKey = (offer: Offer) =>
  offer.store + ":" + offer.product + ":" + offer.region;

/** Puts together the offers that link the same store page. */
export function groupByPage(offers: Offer[]): Offer[][] {
  const pages = new Map<string, Offer[]>();
  for (const offer of offers) {
    const page = pages.get(pageKey(offer));
    if (page) page.push(offer);
    else pages.set(pageKey(offer), [offer]);
  }
  return [...pages.values()];
}

const waitBeforeRetry = (attempt: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, attempt * 700));

/** Tries three times, except after a refusal: insisting would only make it worse. */
export async function readWithRetries<T>(
  read: () => Promise<T>,
  wait: (attempt: number) => Promise<void> = waitBeforeRetry,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (error instanceof StoreRefusal || attempt === 3) throw error;
      await wait(attempt);
    }
  }
}

type Steps<Q extends Quote> = {
  lookup: (offer: Offer) => Promise<Q>;
  save: (offer: Offer, quote: Q) => Promise<void>;
  fail: (offer: Offer, error: unknown) => Promise<void>;
  pause: (store: string, status: number) => Promise<void>;
  /** Gives back offers that were not asked, as they were. */
  release: (offers: Offer[]) => Promise<void>;
};

/** Looks up each page once, two at a time, and returns how many offers got no price. */
export async function refreshPages<Q extends Quote>(
  pages: Offer[][],
  { lookup, save, fail, pause, release }: Steps<Q>,
): Promise<number> {
  const refused = new Set<string>();
  let failed = 0;
  async function refresh(page: Offer[]) {
    const { store } = page[0];
    if (refused.has(store)) return release(page);
    let quote: Q;
    try {
      quote = await lookup(page[0]);
    } catch (error) {
      if (error instanceof StoreRefusal && !refused.has(store)) {
        refused.add(store);
        await pause(store, error.status);
      }
      failed += page.length;
      // Counts as checked, so a page that always fails goes to the end of the queue.
      for (const offer of page) await fail(offer, error);
      return;
    }
    for (const offer of page) {
      let saved = true;
      try {
        await save(offer, quote);
      } catch (error) {
        saved = false;
        await fail(offer, error);
      }
      if (!saved || quote.price === null) failed++;
    }
  }
  for (let i = 0; i < pages.length; i += 2)
    await Promise.all(pages.slice(i, i + 2).map(refresh));
  return failed;
}
