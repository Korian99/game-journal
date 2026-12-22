import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { appearancePaletteSchema } from "../src/features/settings/appearance-contracts";
import {
  defaultJournalPalette,
  gamePalettePresets,
  paletteContrastIssue,
  palettePresets,
  paletteTokens,
} from "../src/features/settings/journal-palette";

it("generates three distinct usable palettes in both modes from the pinned accent", () => {
  for (const accent of ["#000000", "#ffffff", "#808080", "#ff0000", "#00ff00", "#0000ff"]) {
    const palettes = gamePalettePresets(accent, []).map(({ palette }) => palette);
    expect(palettes).toHaveLength(3);
    for (const mode of ["dark", "light"] as const) {
      expect(new Set(palettes.map((palette) => JSON.stringify(palette[mode]))).size).toBe(3);
    }
    for (const palette of palettes) expect(appearancePaletteSchema.parse(palette)).toEqual(palette);
  }
});

it("uses the sampled cover colors when available, including very pale and dark colors", () => {
  const accent = "#a46b32";
  const fallback = gamePalettePresets(accent, []);
  const sampled = gamePalettePresets(accent, ["#fffaf8", "#0b1822", "#9d20ea"]);
  sampled.forEach(({ palette }, index) => {
    expect(palette).not.toEqual(fallback[index].palette);
    expect(appearancePaletteSchema.parse(palette)).toEqual(palette);
  });
  expect(gamePalettePresets("#123456", ["#fffaf8", "#0b1822", "#9d20ea"])).toEqual(sampled);
});

function seededColors(count: number) {
  let seed = 20261119;
  return Array.from({ length: count }, () => {
    seed = (seed * 16807) % 2147483647;
    return "#" + (seed % 0x1000000).toString(16).padStart(6, "0");
  });
}

it("ships presets that the API accepts, with Cuaderno as the default", () => {
  expect(defaultJournalPalette).toBe(palettePresets[0].palette);
  expect(new Set(palettePresets.map(({ label }) => label)).size).toBe(palettePresets.length);
  for (const { palette } of palettePresets) {
    expect(appearancePaletteSchema.parse(palette)).toEqual(palette);
    expect(paletteContrastIssue(palette.dark)).toBeNull();
    expect(paletteContrastIssue(palette.light)).toBeNull();
  }
});

it("paints Cuaderno in CSS with the same colors as its card", () => {
  const css = readFileSync(new URL("../src/features/journal/notebook-theme.css", import.meta.url), "utf8");
  for (const mode of ["dark", "light"] as const) {
    for (const [role, color] of Object.entries(defaultJournalPalette[mode])) {
      expect(css).toContain(`--${role}: var(--journal-palette-${mode}-${role}, ${color});`);
    }
  }
});

it("derives the secondary tokens from the four chosen roles", () => {
  const tokens = paletteTokens({ bg: "#000000", surface: "#000000", text: "#ffffff", accent: "#ffff00" });
  expect(tokens).toEqual({
    bg: "#000000",
    surface: "#000000",
    text: "#ffffff",
    accent: "#ffff00",
    raised: "#141414",
    muted: "#e0e0e0",
    line: "#424242",
    ink: "#000000",
  });
  expect(paletteTokens({ ...tokens, accent: "#2a1a6e" }).ink).toBe("#ffffff");
});

it("explains which role breaks contrast, checking text before the accent", () => {
  const readable = palettePresets[0].palette.dark;
  expect(paletteContrastIssue(readable)).toBeNull();
  expect(paletteContrastIssue({ ...readable, text: "#55565a" })).toMatch(/color de texto/);
  expect(paletteContrastIssue({ ...readable, accent: readable.surface })).toMatch(/acento/);
  expect(paletteContrastIssue({ ...readable, text: readable.bg, accent: readable.bg })).toMatch(/color de texto/);
  const light = palettePresets[0].palette.light;
  expect(paletteContrastIssue({ ...light, accent: "#f0e0c0" })).toMatch(/acento/);
});

it("rejects palettes the dialog would block, as well as malformed ones", () => {
  const palette = palettePresets[1].palette;
  expect(appearancePaletteSchema.safeParse({ ...palette, light: { ...palette.light, text: palette.light.bg } }).success)
    .toBe(false);
  expect(appearancePaletteSchema.safeParse({ ...palette, dark: { ...palette.dark, accent: "#fff" } }).success).toBe(false);
  expect(appearancePaletteSchema.safeParse({ dark: palette.dark }).success).toBe(false);
  expect(appearancePaletteSchema.safeParse({ ...palette, dark: { ...palette.dark, raised: "#000000" } }).success)
    .toBe(false);
  const upper = { ...palette, dark: { ...palette.dark, text: palette.dark.text.toUpperCase() } };
  expect(appearancePaletteSchema.parse(upper)).toEqual(upper);
});

it("always generates three distinct, savable game palettes for arbitrary accents and covers", () => {
  const colors = seededColors(4000);
  for (let index = 0; index < colors.length; index += 4) {
    const [accent, ...cover] = colors.slice(index, index + 4);
    const presets = gamePalettePresets(accent, cover.slice(0, (index / 4) % 4));
    expect(presets.map(({ label }) => label)).toEqual(["Portada", "Ambiental", "Contraste"]);
    for (const { palette } of presets) expect(appearancePaletteSchema.safeParse(palette).success).toBe(true);
    for (const mode of ["dark", "light"] as const) {
      expect(new Set(presets.map(({ palette }) => JSON.stringify(palette[mode]))).size).toBe(3);
    }
  }
});

it("only uses the pinned accent when the cover gave no colors", () => {
  const fromAccent = gamePalettePresets("#346ab4", []);
  expect(gamePalettePresets("#346ab4", [])).toEqual(fromAccent);
  expect(gamePalettePresets("#387152", [])).not.toEqual(fromAccent);
  const partial = gamePalettePresets("#346ab4", ["#9d20ea"]);
  expect(partial[0].palette).not.toEqual(fromAccent[0].palette);
  expect(gamePalettePresets("#000000", ["#9d20ea"])).toEqual(partial);
});

it("puts the darkest cover color behind and the strongest other one in front", () => {
  const dominant = (color: string) => {
    const channels = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
    return "rgb"[channels.indexOf(Math.max(...channels))];
  };
  // Ocarina of Time: the gold logo, the sky and the forest.
  const [cover] = gamePalettePresets("#a46b32", ["#cba24f", "#87aeca", "#28623b"]);
  for (const mode of ["dark", "light"] as const) {
    const { bg, surface, accent } = cover.palette[mode];
    expect([bg, surface].map(dominant)).toEqual(["g", "g"]);
    expect(dominant(accent)).toBe("r");
  }
});

it("keeps a colorless accent on the journal's warm hue", () => {
  const { bg } = gamePalettePresets("#808080", [])[0].palette.dark;
  expect(parseInt(bg.slice(1, 3), 16)).toBeGreaterThan(parseInt(bg.slice(5, 7), 16));
});
