"use client";

import type { Appearance } from "./appearance-contracts";
import { paletteProperties } from "./journal-palette";

// Runs while the browser parses the HTML, so the saved colors are in place
// before the first paint. React takes over the same properties on hydration.
export function AppearanceScript({ appearance }: { appearance: Appearance }) {
  const properties = appearance.palette ? paletteProperties(appearance.palette) : [];
  const html = `(function(light,properties){var root=document.documentElement;root.classList.toggle("light",light);properties.forEach(function(property){root.style.setProperty(property[0],property[1])})})(${appearance.mode === "light"},${JSON.stringify(properties)})`;
  return (
    <script
      // React warns about executable scripts rendered in the browser, where they never run.
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
