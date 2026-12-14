import type { JournalPalette, PaletteMode } from "./journal-palette";

/** A small picture of the app in one palette. */
export function PaletteMiniature({ colors }: { colors: JournalPalette[PaletteMode] }) {
  return (
    <span className="palette-miniature" aria-hidden="true" style={{ background: colors.bg, color: colors.text }}>
      <span className="palette-miniature-nav" style={{ background: colors.surface }}>
        <i style={{ background: colors.accent }} />
        <i />
        <i />
      </span>
      <span className="palette-miniature-page">
        <b>Biblioteca</b>
        <i style={{ background: colors.surface }} />
        <i style={{ background: colors.accent }} />
      </span>
    </span>
  );
}

export function PaletteCards({
  title,
  presets,
  current,
  mode,
  disabled,
  onSelect,
}: {
  title: string;
  presets: readonly { label: string; palette: JournalPalette }[];
  current: JournalPalette;
  mode: PaletteMode;
  disabled: boolean;
  onSelect: (palette: JournalPalette) => void;
}) {
  const currentColors = JSON.stringify(current);
  return (
    <fieldset className="palette-cards">
      <legend>{title}</legend>
      {presets.map(({ label, palette }) => (
        <button
          key={label}
          type="button"
          disabled={disabled}
          aria-pressed={currentColors === JSON.stringify(palette)}
          onClick={() => onSelect(palette)}
        >
          <PaletteMiniature colors={palette[mode]} />
          {label}
        </button>
      ))}
    </fieldset>
  );
}
