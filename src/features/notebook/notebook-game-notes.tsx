import { ChevronRight } from "lucide-react";
import type { JournalEntry } from "@/lib/journal/journal-types";

export const notebookGameMessages = {
  saved: (title: string) => `Recordatorio de ${title} guardado.`,
  saveError: "No se pudo guardar el recordatorio. Volvé a intentarlo.",
};

/** Reads and edits the private reminder of a game in progress. */
export function NotebookGameNotes({
  games,
  selectedId,
  text,
  changedElsewhere,
  disabled,
  canSave,
  canInsert,
  saving,
  onSelect,
  onTextChange,
  onInsertNotes,
  onUseSaved,
  onKeepMine,
  onSave,
}: {
  games: Pick<JournalEntry, "id" | "title" | "device" | "period">[];
  selectedId: string;
  text: string;
  /** The saved reminder, when it changed after this draft was started. */
  changedElsewhere: string | null;
  disabled: boolean;
  canSave: boolean;
  canInsert: boolean;
  saving: boolean;
  onSelect: (id: string) => void;
  onTextChange: (text: string) => void;
  onInsertNotes: () => void;
  onUseSaved: () => void;
  onKeepMine: () => void;
  onSave: () => void;
}) {
  return (
    <details className="notebook-game-note">
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        Notas de un juego en curso
      </summary>
      <div className="notebook-game-fields">
        {!games.length && (
          <p className="notebook-message" id="notebook-game-description">
            Acá aparecen los juegos marcados como Jugando.
          </p>
        )}
        <select
          aria-label="Juego en curso"
          aria-describedby={games.length ? undefined : "notebook-game-description"}
          disabled={disabled || !games.length}
          value={selectedId}
          onChange={(event) => onSelect(event.target.value)}
        >
          <option value="">Elegí un juego</option>
          {games.map((record) => (
            <option key={record.id} value={record.id}>
              {[record.title, record.device, record.period]
                .filter(Boolean)
                .join(" · ")}
            </option>
          ))}
        </select>
        {selectedId && (
          <>
            <textarea
              aria-label="Recordatorio del juego"
              placeholder="Este juego todavía no tiene recordatorio"
              value={text}
              disabled={disabled}
              onChange={(event) => onTextChange(event.target.value)}
            />
            {changedElsewhere !== null && (
              <div className="notebook-game-changed" role="alert">
                <p>El recordatorio guardado cambió mientras editabas:</p>
                <blockquote>{changedElsewhere || "(vacío)"}</blockquote>
                <button type="button" className="secondary" disabled={disabled} onClick={onUseSaved}>
                  Usar el guardado
                </button>
                <button type="button" className="secondary" disabled={disabled} onClick={onKeepMine}>
                  Seguir con el mío
                </button>
              </div>
            )}
            <div className="notebook-game-controls">
              <button
                type="button"
                className="text-button"
                disabled={disabled || !canInsert}
                onClick={onInsertNotes}
              >
                Sumar mis notas
              </button>
              <button
                type="button"
                className={canSave ? "primary" : "secondary"}
                disabled={disabled || !canSave}
                onClick={onSave}
              >
                {saving ? "Guardando…" : "Guardar recordatorio"}
              </button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
