import { useId, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import type { StorePreview } from "@/features/stores/store-preview-contract";
import { hypeLevels } from "@/lib/hype-levels";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { releaseLabel, unknownReleaseDate } from "@/lib/releases";
import { statuses } from "@/lib/types";
import { GameCover } from "../game-cover";
import { HowLongToBeatLink } from "../how-long-to-beat-link";
import { getOwnershipInfo, ownershipOptions } from "../ownership-badge";
import { ReleaseField } from "../release-field";
import { StorePreviewCard } from "./store-preview-card";

const destinations = [
  { status: "upcoming", label: "Próximos" },
  { status: "wishlist", label: statuses.wishlist },
] as const;

/** Asks only for what the destination list shows about a game found in a store. */
export function QuickAddForm({
  draft,
  preview,
  online,
  saving,
  disabled,
  releaseError,
  actionError,
  onFieldChange,
  onSave,
  onFull,
}: {
  draft: JournalEntry;
  preview: StorePreview;
  online: boolean;
  saving: boolean;
  disabled: boolean;
  releaseError: string;
  actionError?: string;
  onFieldChange: (key: keyof JournalEntry, value: string) => void;
  onSave: () => void;
  onFull: () => void;
}) {
  const formId = useId();
  const upcoming = draft.status === "upcoming";
  const ownership = getOwnershipInfo(draft.ownership);
  return (
    <form
      id={formId}
      className="quick-editor-body quick-add"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!disabled) onSave();
      }}
    >
      <div className="quick-add-game">
        <GameCover cover={draft.cover} title={draft.title} size="card" />
        <div>
          <h3>{draft.title}</h3>
          <p>
            {[draft.platforms, preview.store === "steam" ? "Steam" : "Nintendo"]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p>
            Lanzamiento según la tienda:{" "}
            {releaseLabel({
              release:
                preview.fields.release ??
                (preview.fields.year ? undefined : unknownReleaseDate),
              year: preview.fields.year ?? null,
            })}
          </p>
        </div>
      </div>
      <fieldset disabled={disabled}>
        <div className="quick-add-destination" role="group" aria-label="Agregar a">
          {destinations.map(({ status, label }) => (
            <button
              key={status}
              type="button"
              className="secondary"
              aria-pressed={draft.status === status}
              onClick={() => onFieldChange("status", status)}
            >
              {label}
            </button>
          ))}
        </div>
        {upcoming ? (
          <>
            <ReleaseField
              record={draft}
              form={formId}
              error={releaseError}
              onChange={(release) => onFieldChange("release", release)}
            />
            <label>
              Hype
              <select
                value={draft.hype}
                onChange={(event) => onFieldChange("hype", event.target.value)}
              >
                <option value="">Sin definir</option>
                {hypeLevels.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <div className="quick-add-wishlist">
              <label>
                Prioridad
                <input
                  type="text"
                  maxLength={100}
                  value={String(draft.priority ?? "")}
                  onChange={(event) =>
                    onFieldChange("priority", event.target.value)
                  }
                />
              </label>
              <label>
                Acceso
                <select
                  value={ownership.value}
                  onChange={(event) =>
                    onFieldChange("ownership", event.target.value)
                  }
                >
                  {ownershipOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="estimated-field">
                <label>
                  Hs. estimadas
                  <input
                    type="text"
                    value={draft.estimated}
                    onChange={(event) =>
                      onFieldChange("estimated", event.target.value)
                    }
                  />
                </label>
                <HowLongToBeatLink title={draft.title} />
              </div>
            </div>
            <StorePreviewCard preview={preview} />
          </>
        )}
      </fieldset>
      {!online && (
        <p className="quick-editor-notice" role="status">
          Necesitás conexión para guardar.
        </p>
      )}
      {actionError && (
        <p className="error" role="alert">
          {actionError}
        </p>
      )}
      <div className="quick-add-actions">
        <button
          type="button"
          className="text-button"
          disabled={disabled}
          onClick={onFull}
        >
          Abrir formulario completo
        </button>
        <button type="submit" className="primary" disabled={disabled}>
          {saving && <LoaderCircle size={15} className="save-spinner" aria-hidden="true" />}
          {saving
            ? "Guardando…"
            : "Guardar en " + (upcoming ? "Próximos" : statuses.wishlist)}
        </button>
      </div>
    </form>
  );
}
