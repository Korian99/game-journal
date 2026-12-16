import { describe, expect, it, vi } from "vitest";
import type { StoreSearchResult } from "../src/features/stores/store-search";
import {
  createStoreMatchChecker,
  exactStoreMatch,
  type StoreMatches,
} from "../src/features/notebook/store-matches";

const result = (
  title: string,
  store: StoreSearchResult["store"] = "steam",
): StoreSearchResult => ({
  store,
  title,
  id: title,
  url: `https://store.steampowered.com/app/${title.length}/`,
});

describe("exactStoreMatch", () => {
  it("ignores case, accents, punctuation and trademark symbols", () => {
    const found = result("HADES™ II");
    expect(exactStoreMatch("Hades II", [result("Hades"), found])).toBe(found);
    expect(exactStoreMatch("pokemon legends: z-a", [result("Pokémon Legends Z-A")]))
      .toBeDefined();
  });

  it("rejects longer or shorter names", () => {
    expect(exactStoreMatch("Hades", [result("Hades II")])).toBeUndefined();
    expect(
      exactStoreMatch("Metroid Prime 4: Beyond", [
        result("Metroid Prime 4: Beyond – Nintendo Switch 2 Edition"),
      ]),
    ).toBeUndefined();
    expect(exactStoreMatch("", [result("")])).toBeUndefined();
  });
});

describe("createStoreMatchChecker", () => {
  it("searches each game once in both stores and remembers it", async () => {
    const search = vi.fn(async (store: "steam" | "nintendo", title: string) =>
      title === "Hytale" ? [result("Hytale", store)] : [result("Other", store)],
    );
    let latest: ReadonlyMap<string, StoreMatches> = new Map();
    const checker = createStoreMatchChecker(search, (matches) => {
      latest = matches;
    });

    await checker.check(["Hytale", "hytale", "Silksong"]);
    expect(search).toHaveBeenCalledTimes(4);
    expect(latest.get("hytale")?.steam?.store).toBe("steam");
    expect(latest.get("hytale")?.nintendo?.store).toBe("nintendo");
    expect(latest.get("silksong")).toEqual({});

    await checker.check(["Hytale", "Silksong"]);
    expect(search).toHaveBeenCalledTimes(4);
  });

  it("keeps what one store found and asks again after a failure", async () => {
    const search = vi.fn(async (store: "steam" | "nintendo", title: string) => {
      if (store === "nintendo") throw new Error("down");
      return [result(title, store)];
    });
    let latest: ReadonlyMap<string, StoreMatches> = new Map();
    const checker = createStoreMatchChecker(search, (matches) => {
      latest = matches;
    });
    await checker.check(["Hytale"]);
    expect(latest.get("hytale")?.steam).toBeDefined();
    await checker.check(["Hytale"]);
    expect(search).toHaveBeenCalledTimes(4);
  });

  it("runs at most the given number of games at a time", async () => {
    let active = 0;
    let most = 0;
    const search = vi.fn(async () => {
      active += 1;
      most = Math.max(most, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return [];
    });
    const checker = createStoreMatchChecker(search, () => {}, 2);
    await checker.check(["A1", "B2", "C3", "D4", "E5"]);
    expect(search).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
  });
});
