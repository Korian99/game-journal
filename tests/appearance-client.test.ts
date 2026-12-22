import { afterEach, expect, it, vi } from "vitest";
import { defaultGameThemeColor, sampleCoverColors } from "../src/features/library/game-theme-colors";
import { palettePresets } from "../src/features/settings/journal-palette";
import { readLegacyAppearance } from "../src/features/settings/use-member-appearance";

const member = "10000000-0000-4000-8000-000000000001";
const entryId = "20000000-0000-4000-8000-000000000001";
const palette = palettePresets[3].palette;

function storage(values: Record<string, string>) {
  vi.stubGlobal("localStorage", { getItem: (key: string) => values[key] ?? null });
}
afterEach(() => vi.unstubAllGlobals());

it("starts from the defaults when nothing was stored on this device", () => {
  storage({});
  expect(readLegacyAppearance(member)).toEqual({ mode: "dark", palette: null, game: null });
});

it("migrates the theme, this member's palette and pin from local storage", () => {
  storage({
    "journal-theme": "light",
    [`journal-custom-palette:${member}`]: JSON.stringify(palette),
    [`journal-library-cover:${member}`]: JSON.stringify({ entryId, color: "#346ab4" }),
    "journal-custom-palette:other": JSON.stringify(palettePresets[1].palette),
  });
  expect(readLegacyAppearance(member)).toEqual({ mode: "light", palette, game: { entryId, color: "#346ab4" } });
});

it("accepts the older pin format that stored only the entry id", () => {
  storage({ [`journal-library-cover:${member}`]: entryId });
  expect(readLegacyAppearance(member).game).toEqual({ entryId, color: defaultGameThemeColor });
});

it("ignores corrupt, unreadable or unknown values instead of blocking the migration", () => {
  storage({
    "journal-theme": "sepia",
    [`journal-custom-palette:${member}`]: "{not json",
    [`journal-library-cover:${member}`]: "{\"entryId\":",
  });
  expect(readLegacyAppearance(member)).toEqual({ mode: "dark", palette: null, game: null });
  storage({
    [`journal-custom-palette:${member}`]: JSON.stringify({ ...palette, dark: { ...palette.dark, text: palette.dark.bg } }),
    [`journal-library-cover:${member}`]: "not-a-uuid",
  });
  expect(readLegacyAppearance(member)).toEqual({ mode: "dark", palette: null, game: null });
});

function stubCover(pixels: number[][], ok = true) {
  const data = new Uint8ClampedArray(64 * 64 * 4);
  pixels.forEach((pixel, index) => data.set(pixel, index * 4));
  const close = vi.fn();
  const drawImage = vi.fn();
  const fetch = vi.fn(async () => ({ ok, blob: async () => new Blob() }));
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ close })));
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => ({ drawImage, getImageData: () => ({ data }) }) }),
  });
  return { fetch, close, drawImage };
}

it("returns the most vivid cover colors, even when paler ones cover more of it", async () => {
  const pixels = [
    ...Array(5).fill([200, 40, 40, 255]),
    ...Array(5).fill([220, 60, 50, 255]),
    ...Array(6).fill([40, 80, 200, 255]),
    ...Array(4).fill([40, 160, 70, 255]),
    ...Array(2).fill([180, 160, 20, 255]),
    ...Array(20).fill([128, 128, 128, 255]),
    ...Array(20).fill([10, 20, 40, 255]),
    ...Array(20).fill([230, 210, 200, 255]),
    ...Array(20).fill([255, 0, 0, 100]),
  ];
  const { fetch, close } = stubCover(pixels);
  const signal = new AbortController().signal;
  expect(await sampleCoverColors("https://covers.example/cover.jpg", signal)).toEqual(["#d2322d", "#2850c8", "#28a046"]);
  expect(fetch).toHaveBeenCalledWith("https://covers.example/cover.jpg", {
    credentials: "omit", mode: "cors", referrerPolicy: "no-referrer", signal,
  });
  expect(close).toHaveBeenCalledOnce();
});

it("prefers a small vivid logo and tunic to the paper or sky around them", async () => {
  stubCover([
    ...Array(2500).fill([214, 204, 170, 255]),
    ...Array(500).fill([173, 209, 235, 255]),
    ...Array(350).fill([40, 130, 50, 255]),
    ...Array(300).fill([225, 170, 40, 255]),
    [255, 0, 255, 255],
  ]);
  const colors = await sampleCoverColors("https://covers.example/cover.jpg", new AbortController().signal);
  expect(colors.slice(0, 2).sort()).toEqual(["#288232", "#e1aa28"]);
  expect(colors).not.toContain("#ff00ff");
});

it("returns no colors for a failed download or a colorless cover", async () => {
  const signal = new AbortController().signal;
  const failed = stubCover([], false);
  expect(await sampleCoverColors("https://covers.example/missing.jpg", signal)).toEqual([]);
  expect(failed.close).not.toHaveBeenCalled();
  stubCover(Array(4096).fill([90, 90, 90, 255]));
  expect(await sampleCoverColors("https://covers.example/gray.jpg", signal)).toEqual([]);
});
