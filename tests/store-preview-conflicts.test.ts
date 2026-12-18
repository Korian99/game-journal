import { expect, it } from "vitest";
import {
  comparableTitle,
  storePreviewConflicts,
} from "../src/features/entries/store-preview-conflicts";
import type { StorePreview } from "../src/features/stores/store-preview-contract";

const preview: StorePreview = {
  url: "https://www.nintendo.com/us/store/products/castlevania-switch/",
  store: "nintendo",
  region: "US",
  checkedAt: "2026-12-18T12:00:00Z",
  fields: { title: "CASTLEVANIA Belmont's Curse", release: "19/03/2027", year: 2027 },
  cover: {
    provider: "nintendo",
    providerUrl: "https://assets.nintendo.com/image/upload/castlevania.jpg",
  },
  quote: { status: "upcoming", price: null, regular: null, currency: null, discount: 0 },
};
const steamCover = {
  provider: "steam" as const,
  providerUrl:
    "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1/header.jpg",
};

it.each([
  ["Castlevania: Belmont's Curse™", "CASTLEVANIA Belmont's Curse"],
  ["Pokémon® Legends Z-A", "Pokemon Legends: Z‑A"],
  ["Hades II", "HADES  II ©"],
])("treats %s and %s as the same title", (a, b) => {
  expect(comparableTitle(a)).toBe(comparableTitle(b));
});

it("keeps titles with different words apart", () => {
  expect(comparableTitle("Hades II")).not.toBe(comparableTitle("Hades"));
});

it("lists only filled-in values that differ", () => {
  expect(
    storePreviewConflicts(
      { title: "Castlevania: Belmont's Curse™", release: "2026", year: 2026, cover: steamCover },
      preview,
      { replaceProviderCover: true },
    ),
  ).toEqual([
    { field: "release", current: "2026", incoming: "19/03/2027" },
    { field: "cover", current: steamCover.providerUrl, incoming: preview.cover!.providerUrl },
  ]);
});

it("doesn't ask about empty fields, unknown dates or kept covers", () => {
  expect(storePreviewConflicts({ title: "", release: "", year: null }, preview)).toEqual([]);
  expect(
    storePreviewConflicts(
      { title: "Castlevania Belmont's Curse", release: "unknown", year: null, cover: steamCover },
      preview,
    ),
  ).toEqual([]);
});

it("uses the year when there is no full date", () => {
  expect(
    storePreviewConflicts({ title: "Castlevania Belmont's Curse", year: 2025 }, preview),
  ).toEqual([{ field: "release", current: "2025", incoming: "19/03/2027" }]);
});
