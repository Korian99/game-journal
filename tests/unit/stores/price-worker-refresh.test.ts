import { describe, expect, it, vi } from "vitest";
import {
  checkStoreResponse,
  groupByPage,
  readWithRetries,
  refreshPages,
  StoreRefusal,
  type Offer,
} from "../../../supabase/functions/price-worker/refresh";

const offer = (id: string, product: string, store = "steam"): Offer => ({
  id,
  product,
  store,
  region: "AR",
  url: "https://store.steampowered.com/app/" + product + "/",
  checked_at: null,
});
const steps = (lookup: (offer: Offer) => Promise<{ price: number | null }>) => ({
  lookup: vi.fn(lookup),
  save: vi.fn(async () => {}),
  fail: vi.fn(async () => {}),
  pause: vi.fn(async () => {}),
  release: vi.fn(async () => {}),
});

describe("price worker refresh", () => {
  it("asks a shared page once and saves the answer for every game", async () => {
    const offers = [offer("a", "1"), offer("b", "2"), offer("c", "1")];
    const work = steps(async () => ({ price: 10 }));
    expect(await refreshPages(groupByPage(offers), work)).toBe(0);
    expect(work.lookup).toHaveBeenCalledTimes(2);
    expect(work.save).toHaveBeenCalledTimes(3);
    expect(work.save).toHaveBeenCalledWith(offers[2], { price: 10 });
  });

  it("keeps the same product apart in another region", () => {
    expect(groupByPage([offer("a", "1"), { ...offer("b", "1"), region: "US" }])).toHaveLength(2);
  });

  it("stops asking a store that refuses, but not the other one", async () => {
    const offers = [
      offer("a", "1"),
      offer("n", "9", "nintendo"),
      offer("b", "2"),
      offer("m", "8", "nintendo"),
    ];
    const work = steps(async ({ store }) => {
      if (store === "steam") throw new StoreRefusal(429);
      return { price: 5 };
    });
    expect(await refreshPages(groupByPage(offers), work)).toBe(1);
    expect(work.lookup).toHaveBeenCalledTimes(3);
    expect(work.pause).toHaveBeenCalledExactlyOnceWith("steam", 429);
    expect(work.fail).toHaveBeenCalledTimes(1);
    expect(work.release).toHaveBeenCalledExactlyOnceWith([offers[2]]);
    expect(work.save).toHaveBeenCalledTimes(2);
  });

  it("saves the other games when one of them fails", async () => {
    const offers = [offer("a", "1"), offer("b", "1")];
    const work = steps(async () => ({ price: 10 }));
    work.save.mockRejectedValueOnce(Error("busy"));
    expect(await refreshPages(groupByPage(offers), work)).toBe(1);
    expect(work.save).toHaveBeenCalledTimes(2);
    expect(work.fail).toHaveBeenCalledTimes(1);
  });

  it("retries an outage but never a refusal", async () => {
    const wait = async () => {};
    const outage = vi.fn(async () => checkStoreResponse(503));
    await expect(readWithRetries(outage, wait)).rejects.toThrow("Tienda respondió 503");
    expect(outage).toHaveBeenCalledTimes(3);
    for (const status of [403, 429]) {
      const refusal = vi.fn(async () => checkStoreResponse(status));
      await expect(readWithRetries(refusal, wait)).rejects.toBeInstanceOf(StoreRefusal);
      expect(refusal).toHaveBeenCalledTimes(1);
    }
  });
});
