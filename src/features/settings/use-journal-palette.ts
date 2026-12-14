import { useLayoutEffect } from "react";
import { paletteProperties, type JournalPalette } from "./journal-palette";

export function useJournalPalette(palette: JournalPalette | null) {
  useLayoutEffect(() => {
    if (!palette) return;
    const style = document.documentElement.style;
    const properties = paletteProperties(palette);
    properties.forEach(([name, color]) => style.setProperty(name, color));
    return () => properties.forEach(([name]) => style.removeProperty(name));
  }, [palette]);
}
