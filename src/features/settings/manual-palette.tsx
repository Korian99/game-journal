import { useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  paletteContrastIssue,
  paletteRoles,
  type JournalPalette,
  type PaletteMode,
} from "./journal-palette";
import { PaletteMiniature } from "./palette-cards";

/** Edits each color of the mode in use. Nothing changes until it is applied. */
export function ManualPalette({
  palette,
  mode,
  disabled,
  onApply,
}: {
  palette: JournalPalette;
  mode: PaletteMode;
  disabled: boolean;
  onApply: (palette: JournalPalette) => Promise<boolean>;
}) {
  const [edits, setEdits] = useState<Partial<JournalPalette[PaletteMode]>>({});
  const colors = { ...palette[mode], ...edits };
  const draft = { ...palette, [mode]: colors };
  const changed = paletteRoles.some(([role]) => colors[role] !== palette[mode][role]);
  const issue = changed ? paletteContrastIssue(colors) : null;
  return (
    <details className="manual-palette">
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        Avanzado: elegir cada color a mano
      </summary>
      <div className="manual-palette-body">
        <fieldset className="manual-palette-colors">
          <legend>Colores del tema {mode === "light" ? "claro" : "oscuro"}</legend>
          {paletteRoles.map(([role, label]) => (
            <label key={role}>
              <input
                type="color"
                value={colors[role]}
                disabled={disabled}
                onChange={(event) => {
                  const color = event.currentTarget.value;
                  setEdits((previous) => ({ ...previous, [role]: color }));
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {changed && (
          <div className="manual-palette-result">
            <PaletteMiniature colors={colors} />
            <button type="button" className="text-button" onClick={() => setEdits({})}>
              Descartar cambios
            </button>
            <button
              type="button"
              className="primary"
              disabled={disabled || !!issue}
              onClick={async () => {
                if (await onApply(draft)) setEdits({});
              }}
            >
              Aplicar colores
            </button>
          </div>
        )}
        {issue && <p role="alert" className="manual-palette-error">{issue}</p>}
      </div>
    </details>
  );
}
