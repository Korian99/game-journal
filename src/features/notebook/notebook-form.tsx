import type { ComponentProps } from "react";
import { NotebookGameNotes } from "./notebook-game-notes";
import { NotebookNotesEditor } from "./notebook-notes-editor";

export const notebookFormMessages = {
  saved: "Guardado",
  loadError: "No se pudo cargar el cuaderno. Volvé a intentarlo.",
  saveError: "No se pudo guardar el cuaderno. Volvé a intentarlo.",
};

export function NotebookForm({
  notes,
  disabled,
  saving,
  loadError,
  error,
  saved,
  game,
  onRetry,
  onSave,
}: {
  notes: Omit<ComponentProps<typeof NotebookNotesEditor>, "disabled">;
  disabled: boolean;
  saving: boolean;
  loadError: boolean;
  error: string;
  saved: string;
  game: Omit<ComponentProps<typeof NotebookGameNotes>, "disabled">;
  onRetry: () => void;
  onSave: () => void;
}) {
  return (
    <div className="modal-body notebook-modal-body">
      <NotebookNotesEditor {...notes} disabled={disabled} />
      <NotebookGameNotes {...game} disabled={disabled} />
      {error && (
        <p className="notebook-message" role="alert">
          {error}
        </p>
      )}
      {loadError && (
        <button className="secondary" onClick={onRetry}>
          Reintentar carga
        </button>
      )}
      <div className="notebook-save-row">
        {saved && (
          <p className="notebook-message notebook-saved" role="status">
            {saved}
          </p>
        )}
        <button className="primary" disabled={disabled} onClick={onSave}>
          {/* Two texts can be unsaved: say which one this button saves. */}
          {saving ? "Guardando…" : game.canSave ? "Guardar cuaderno" : "Guardar"}
        </button>
      </div>
    </div>
  );
}
