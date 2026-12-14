import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { AppearanceScript } from "../src/features/settings/appearance-script";
import { palettePresets, paletteTokens } from "../src/features/settings/journal-palette";
import type { Appearance } from "../src/features/settings/appearance-contracts";

function run(appearance: Appearance) {
  const markup = renderToStaticMarkup(createElement(AppearanceScript, { appearance }));
  const source = /^<script type="text\/javascript">(.*)<\/script>$/.exec(markup)![1];
  const toggle = vi.fn();
  const properties = new Map<string, string>();
  new Function("document", source)({
    documentElement: {
      classList: { toggle },
      style: { setProperty: (name: string, value: string) => properties.set(name, value) },
    },
  });
  return { toggle, properties };
}

it("applies the saved mode and every palette color while the page is parsed", () => {
  const palette = palettePresets[3].palette;
  const { toggle, properties } = run({ mode: "light", palette, game: null });
  expect(toggle).toHaveBeenCalledWith("light", true);
  for (const mode of ["dark", "light"] as const) {
    for (const [role, color] of Object.entries(paletteTokens(palette[mode]))) {
      expect(properties.get(`--journal-palette-${mode}-${role}`)).toBe(color);
    }
  }
});

it("leaves the default colors alone when no palette is saved", () => {
  const { toggle, properties } = run({ mode: "dark", palette: null, game: null });
  expect(toggle).toHaveBeenCalledWith("light", false);
  expect(properties.size).toBe(0);
});
