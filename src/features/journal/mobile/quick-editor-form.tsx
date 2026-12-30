import { useId, useState } from "react";
import { LoaderCircle } from "lucide-react";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { QuickFields } from "@/lib/journal/quick-editing";
import { hypeLevels } from "@/lib/hype-levels";
import { statuses } from "@/lib/types";
import { getOwnershipInfo, ownershipOptions } from "@/lib/journal/ownership";
import { ScoreRuler } from "@/features/library/score-ruler";
import type { ReviewedEntry } from "@/features/library/similar-reviews";
import { ReleaseField } from "@/features/entries/release-field";

export const quickEditorFormMessages = {
  saveError: "No se pudo guardar.",
  validationError: "Revisá los valores.",
};

export function QuickEditorForm({
  entry,
  games,
  entryStatus,
  fields,
  played,
  canStart,
  online,
  saving,
  dirty,
  transitioningTo,
  error,
  onFieldChange,
  onStatusTransition,
  onSave,
  onFull,
  onCancel,
}: {
  entry: JournalEntry;
  /** Your scored games, to compare a score with. */
  games: ReviewedEntry[];
  entryStatus: JournalEntry["status"];
  fields: QuickFields;
  played: boolean;
  canStart: boolean;
  online: boolean;
  saving: boolean;
  dirty: boolean;
  transitioningTo: "playing" | "completed" | "";
  error: string;
  onFieldChange: (key: keyof QuickFields, value: string) => void;
  onStatusTransition: (status: "playing" | "completed") => void;
  onSave: () => void;
  onFull: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const [scoring, setScoring] = useState(false);
  const ownership = getOwnershipInfo(fields.ownership);
  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <fieldset disabled={saving || !online || !!transitioningTo}>
        <div className="quick-editor-numbers quick-editor-status-row">
          <label>
            Estado
            <select
              aria-label="Estado"
              value={fields.status}
              onChange={(event) => onFieldChange("status", event.target.value)}
            >
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div>
            {canStart && (
              <button
                type="button"
                className="secondary"
                disabled={saving || !online || !!transitioningTo}
                aria-busy={transitioningTo === "playing"}
                onClick={() => onStatusTransition("playing")}
              >
                {transitioningTo === "playing" && (
                  <LoaderCircle size={15} className="save-spinner" />
                )}
                {transitioningTo === "playing"
                  ? entryStatus === "paused"
                    ? "Retomando…"
                    : "Empezando…"
                  : entryStatus === "paused"
                    ? "Retomar"
                    : "Empezar"}
              </button>
            )}
            {entryStatus === "playing" && (
              <button
                type="button"
                className="secondary"
                disabled={saving || !online || !!transitioningTo}
                aria-busy={transitioningTo === "completed"}
                onClick={() => onStatusTransition("completed")}
              >
                {transitioningTo === "completed" && (
                  <LoaderCircle size={15} className="save-spinner" />
                )}
                {transitioningTo === "completed" ? "Terminando…" : "Terminar"}
              </button>
            )}
          </div>
        </div>
        {played ? (
          <>
            <div className="quick-editor-numbers">
              <label>
                Hs. jugadas
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={fields.hours}
                  onChange={(event) => onFieldChange("hours", event.target.value)}
                />
              </label>
              <label>
                Reseña / 100
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  value={fields.rating}
                  onFocus={() => setScoring(true)}
                  onChange={(event) =>
                    onFieldChange("rating", event.target.value)
                  }
                />
              </label>
            </div>
            {scoring && (
              <ScoreRuler
                entry={entry}
                games={games}
                value={fields.rating}
                onPick={(rating) => onFieldChange("rating", rating)}
              />
            )}
            <label>
              Impresiones
              <textarea
                rows={2}
                value={fields.impression}
                onChange={(event) =>
                  onFieldChange("impression", event.target.value)
                }
              />
            </label>
          </>
        ) : (
          <>
            <div className={fields.status === "upcoming" ? "quick-editor-numbers" : undefined}>
              <label>
                Prioridad
                <input
                  type="text"
                  value={fields.priority}
                  maxLength={100}
                  onChange={(event) =>
                    onFieldChange("priority", event.target.value)
                  }
                />
              </label>
              {fields.status === "upcoming" && (
                <label>
                  Hype
                  <select
                    value={fields.hype}
                    onChange={(event) => onFieldChange("hype", event.target.value)}
                  >
                    <option value="" disabled>
                      Elegí el hype…
                    </option>
                    {fields.hype && !hypeLevels.includes(fields.hype) && (
                      <option value={fields.hype}>{fields.hype} (actual)</option>
                    )}
                    {hypeLevels.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {fields.status === "wishlist" && (
              <div className="quick-editor-numbers">
                <label>
                  Acceso
                  <select
                    value={ownership.value}
                    onChange={(event) =>
                      onFieldChange("ownership", event.target.value)
                    }
                  >
                    {!ownershipOptions.includes(ownership) && (
                      <option value={ownership.value} disabled>
                        {ownership.label}
                      </option>
                    )}
                    {ownershipOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Hs. estimadas
                  <input
                    type="text"
                    value={fields.estimated}
                    onChange={(event) =>
                      onFieldChange("estimated", event.target.value)
                    }
                  />
                </label>
              </div>
            )}
            {fields.status === "upcoming" && (
              <ReleaseField
                record={
                  fields.release === (entry.release ?? "")
                    ? entry
                    : { release: fields.release, year: entry.year }
                }
                form={formId}
                error=""
                onChange={(release) => onFieldChange("release", release)}
              />
            )}
          </>
        )}
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="quick-editor-actions">
        <button
          type="button"
          className="text-button"
          disabled={saving || !!transitioningTo}
          onClick={onFull}
        >
          Abrir formulario completo
        </button>
        <div className="button-row">
          <button
            type="button"
            className="secondary"
            disabled={saving || !!transitioningTo}
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="primary"
            disabled={saving || !!transitioningTo || !online || !dirty}
          >
            {saving ? (
              <>
                <LoaderCircle size={15} className="save-spinner" />
                Guardando…
              </>
            ) : (
              "Guardar"
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
