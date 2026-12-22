export const paletteRoles = [
  ["bg", "Fondo"],
  ["surface", "Superficies"],
  ["text", "Texto"],
  ["accent", "Acento"],
] as const;

type Role = (typeof paletteRoles)[number][0];
export type PaletteMode = "dark" | "light";
type RoleColors = Record<Role, string>;
export type JournalPalette = Record<PaletteMode, RoleColors>;

export const palettePresets = [
  {
    label: "Cuaderno",
    palette: {
      dark: { bg: "#211c17", surface: "#322a22", text: "#f4ead6", accent: "#e2ad4a" },
      light: { bg: "#ecdfc8", surface: "#faf3e5", text: "#35281c", accent: "#9a5518" },
    },
  },
  {
    label: "Bosque",
    palette: {
      dark: { bg: "#10231a", surface: "#1d3a2a", text: "#f7f0d6", accent: "#e8bd45" },
      light: { bg: "#d9e6cf", surface: "#f5f9ee", text: "#1d3b29", accent: "#8a6212" },
    },
  },
  {
    label: "Océano",
    palette: {
      dark: { bg: "#0d1c2e", surface: "#19314b", text: "#eef5fb", accent: "#ff9c74" },
      light: { bg: "#d3e5ef", surface: "#f2f9fc", text: "#14314a", accent: "#b3452a" },
    },
  },
  {
    label: "Ciruela",
    palette: {
      dark: { bg: "#20122b", surface: "#382047", text: "#fdf0e6", accent: "#f7b05a" },
      light: { bg: "#eedcea", surface: "#fcf3f9", text: "#3b2045", accent: "#a3451c" },
    },
  },
] satisfies { label: string; palette: JournalPalette }[];

export const defaultJournalPalette = palettePresets[0].palette;

function channels(color: string) {
  return [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
}

function luminance(color: string) {
  const [red, green, blue] = channels(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function contrast(first: string, second: string) {
  const a = luminance(first) + 0.05;
  const b = luminance(second) + 0.05;
  return Math.max(a, b) / Math.min(a, b);
}

function mix(first: string, second: string, amount: number) {
  const target = channels(second);
  return "#" + channels(first).map((channel, index) =>
    Math.round(channel + (target[index] - channel) * amount).toString(16).padStart(2, "0"),
  ).join("");
}

export function paletteTokens(colors: RoleColors) {
  return {
    ...colors,
    raised: mix(colors.surface, colors.text, 0.08),
    muted: mix(colors.text, colors.surface, 0.12),
    line: mix(colors.surface, colors.text, 0.26),
    ink: luminance(colors.accent) > 0.179 ? "#000000" : "#ffffff",
  };
}

export function paletteProperties(palette: JournalPalette): [name: string, color: string][] {
  return (["dark", "light"] as const).flatMap((mode) =>
    Object.entries(paletteTokens(palette[mode])).map(([role, color]): [string, string] =>
      [`--journal-palette-${mode}-${role}`, color]),
  );
}

export function paletteContrastIssue(colors: RoleColors) {
  const { bg, surface, raised, text, muted, accent } = paletteTokens(colors);
  if ([bg, surface, raised].some((base) => contrast(base, text) < 4.5 || contrast(base, muted) < 4.5)) {
    return "Elegí un color de texto que contraste más con el fondo y las superficies.";
  }
  if ([bg, surface, raised].some((base) => contrast(base, accent) < 3)) {
    return "Elegí un acento que se distinga mejor del fondo y las superficies.";
  }
  return null;
}

type Hsl = [hue: number, saturation: number, lightness: number];

function toHsl(color: string): Hsl {
  const [red, green, blue] = channels(color).map((channel) => channel / 255);
  const high = Math.max(red, green, blue);
  const range = high - Math.min(red, green, blue);
  const lightness = high - range / 2;
  if (!range) return [0, 0, lightness];
  const sector = high === red
    ? ((green - blue) / range + 6) % 6
    : high === green ? (blue - red) / range + 2 : (red - green) / range + 4;
  return [sector * 60, range / (1 - Math.abs(2 * lightness - 1)), lightness];
}

function fromHsl([hue, saturation, lightness]: Hsl) {
  const strength = saturation * Math.min(lightness, 1 - lightness);
  return "#" + [0, 8, 4].map((offset) => {
    const step = (offset + hue / 30) % 12;
    const channel = lightness - strength * Math.max(-1, Math.min(step - 3, 9 - step, 1));
    return Math.round(channel * 255).toString(16).padStart(2, "0");
  }).join("");
}

// Grays have no hue of their own, so they lean on the journal's warm one.
const neutralHue = 35;

function tone(color: string) {
  const [hue, saturation] = toHsl(color);
  return saturation < 0.08 ? { hue: neutralHue, saturation: 0.12 } : { hue, saturation };
}

function turnHue(color: string, degrees: number) {
  const { hue } = tone(color);
  return fromHsl([(hue + degrees) % 360, 0.6, 0.5]);
}

/** Keeps the accent vivid and changes its lightness until it can be told apart. */
function withReadableAccent(colors: Omit<RoleColors, "accent">, accent: string, mode: PaletteMode): RoleColors {
  const { hue, saturation } = tone(accent);
  const [start, step] = mode === "dark" ? [0.58, 0.02] : [0.42, -0.02];
  for (let lightness = start; lightness > 0.1 && lightness < 0.95; lightness += step) {
    const choice = { ...colors, accent: fromHsl([hue, Math.max(saturation, 0.6), lightness]) };
    if (!paletteContrastIssue(choice)) return choice;
  }
  return { ...colors, accent: mode === "dark" ? "#ffffff" : "#000000" };
}

/** One color tints the background and surfaces, and the other is the accent. */
function twoColorPalette(base: string, accent: string): JournalPalette {
  const { hue, saturation } = tone(base);
  const tint = Math.min(saturation, 0.5);
  return {
    dark: withReadableAccent({
      bg: fromHsl([hue, tint * 0.8, 0.1]),
      surface: fromHsl([hue, tint * 0.7, 0.175]),
      text: fromHsl([tone(accent).hue, 0.45, 0.93]),
    }, accent, "dark"),
    light: withReadableAccent({
      bg: fromHsl([hue, tint * 0.7, 0.88]),
      surface: fromHsl([hue, tint * 0.7, 0.96]),
      text: fromHsl([hue, tint, 0.17]),
    }, accent, "light"),
  };
}

/** `coverColors` come strongest first. The darkest one makes the first background. */
export function gamePalettePresets(accent: string, coverColors: readonly string[]) {
  const colors = coverColors.length ? coverColors : [accent];
  const base = colors.reduce((darkest, color) => luminance(color) < luminance(darkest) ? color : darkest);
  const [second = turnHue(base, 150), third = turnHue(base, 40)] = colors.filter((color) => color !== base);
  return [
    { label: "Portada", palette: twoColorPalette(base, second) },
    { label: "Ambiental", palette: twoColorPalette(second, third) },
    { label: "Contraste", palette: twoColorPalette(third, second) },
  ];
}
