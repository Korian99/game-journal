"use client";
import { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { GameCover } from "@/features/entries/game-cover";
import type { SteamHoursReview, SteamHoursRow } from "./steam-hours";
import "./steam-hours.css";

const format = (hours: number) =>
  hours.toLocaleString("es-AR", { maximumFractionDigits: 1 }) + " h";

export function SteamHoursDialog({
  review,
  saving,
  disabled,
  error,
  onClose,
  onSave,
}: {
  review: SteamHoursReview;
  saving: boolean;
  disabled: boolean;
  error: string;
  onClose: () => void;
  onSave: (rows: SteamHoursRow[]) => void;
}) {
  const [selected, setSelected] = useState(
    () => new Set(review.missing.map((row) => row.entry.id)),
  );
  const groups = [
    { title: "Sin horas en tu diario", rows: review.missing },
    { title: "Con otras horas", rows: review.different },
    {
      title: "Con varias partidas",
      hint: "Steam suma todas las partidas en un solo total.",
      rows: review.replayed,
    },
  ].filter((group) => group.rows.length);
  const chosen = groups
    .flatMap((group) => group.rows)
    .filter((row) => selected.has(row.entry.id));
  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }
  return (
    <Modal open title="Horas de Steam" closeDisabled={saving} onClose={() => !saving && onClose()}>
      <div className="modal-body steam-hours">
        <p className="muted">
          {groups.length
            ? "Elegí qué horas guardar. Nada cambia hasta que confirmes."
            : "No hay horas nuevas para guardar."}
        </p>
        {groups.map(({ title, hint, rows }) => (
          <section key={title}>
            <h3>
              {title} · {rows.length}
            </h3>
            {hint && <p className="fine-print">{hint}</p>}
            <ul>
              {rows.map(({ entry, steamHours }) => (
                <li key={entry.id}>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`${entry.title}: ${entry.hours === null ? "sin horas" : format(entry.hours)} en tu diario, ${format(steamHours)} en Steam`}
                      checked={selected.has(entry.id)}
                      disabled={saving}
                      onChange={() => toggle(entry.id)}
                    />
                    <span className="steam-hours-cover" aria-hidden="true">
                      <GameCover cover={entry.cover} title={entry.title} />
                    </span>
                    <span className="steam-hours-title">
                      {entry.title}
                      {rows === review.replayed && entry.period && (
                        <small className="muted">{entry.period}</small>
                      )}
                    </span>
                    <span className="steam-hours-change" aria-hidden="true">
                      <span className="muted">
                        {entry.hours === null ? "—" : format(entry.hours)}
                      </span>
                      {" → "}
                      <strong>
                        {format(steamHours)}
                      </strong>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="fine-print">
          Ya coinciden: {review.matching}. Sin horas en tu cuenta de Steam:{" "}
          {review.notFound}.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="secondary" disabled={saving} onClick={onClose}>
            {groups.length ? "Cancelar" : "Cerrar"}
          </button>
          {groups.length > 0 && (
            <button
              className="primary"
              disabled={saving || disabled || !chosen.length}
              onClick={() => onSave(chosen)}
            >
              {saving
                ? "Guardando…"
                : `Guardar ${chosen.length} ${chosen.length === 1 ? "juego" : "juegos"}`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
