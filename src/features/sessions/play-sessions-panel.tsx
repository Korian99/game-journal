"use client";

import { useRef, useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  formatSessionHours,
  sessionDayLabel,
  sessionTotals,
} from "./play-sessions";
import type { PlaySessions } from "./use-play-sessions";

/**
 * Dated notes about a game, kept apart from its entry. Each change is saved
 * on its own, so the entry form never has to be saved for them.
 */
export function PlaySessionsPanel({
  entryId,
  play,
  online,
  disabled,
}: {
  entryId: string;
  play: PlaySessions;
  online: boolean;
  disabled: boolean;
}) {
  const { sessions, state, draft, editing, busy, error, status } = play;
  const [confirmDelete, setConfirmDelete] = useState("");
  const noteInput = useRef<HTMLInputElement>(null);
  const locked = disabled || busy || !online || state !== "ready";
  const totals = sessionTotals(sessions);

  return (
    <section className="editor-section play-sessions" aria-labelledby={`sessions-${entryId}`}>
      <h3 id={`sessions-${entryId}`}>Sesiones</h3>
      {state === "ready" && (
        <p className="play-sessions-totals">
          {totals.count === 0
            ? "Todavía no anotaste sesiones."
            : `${totals.count} ${totals.count === 1 ? "sesión" : "sesiones"}` +
              (totals.hours ? ` · ${formatSessionHours(totals.hours)} anotadas` : "")}
        </p>
      )}
      <form
        className="play-sessions-form"
        aria-label="Nueva sesión"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!locked && (await play.add()))
            requestAnimationFrame(() => noteInput.current?.focus());
        }}
      >
        <label>
          <span>Fecha</span>
          <input
            type="date"
            required
            value={draft.played_on}
            disabled={locked}
            onChange={(event) => play.setDraft({ played_on: event.target.value })}
          />
        </label>
        <label className="play-sessions-note">
          <span>¿Qué pasó hoy?</span>
          <input
            ref={noteInput}
            type="text"
            maxLength={2000}
            placeholder="Una línea sobre la sesión"
            value={draft.note}
            disabled={locked}
            onChange={(event) => play.setDraft({ note: event.target.value })}
          />
        </label>
        <label className="play-sessions-hours">
          <span>Horas</span>
          <input
            type="text"
            inputMode="decimal"
            placeholder="—"
            value={draft.hours}
            disabled={locked}
            onChange={(event) => play.setDraft({ hours: event.target.value })}
          />
        </label>
        <button type="submit" className="primary" disabled={locked}>
          <Plus size={16} aria-hidden="true" />
          Agregar
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
          {state === "failed" && (
            <>
              {" "}
              <button type="button" className="text-button" onClick={() => void play.load()}>
                Reintentar
              </button>
            </>
          )}
        </p>
      )}
      <p className="play-sessions-status" role="status">
        {status}
      </p>
      {state === "loading" && <p className="muted">Cargando sesiones…</p>}
      {sessions.length > 0 && (
        <ol className="play-sessions-list" aria-label="Sesiones anotadas">
          {sessions.map((session) =>
            editing?.id === session.id ? (
              <li key={session.id} className="editing">
                <form
                  className="play-sessions-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!locked) void play.saveEdit();
                  }}
                  aria-label="Editar sesión"
                >
                  <label>
                    <span>Fecha</span>
                    <input
                      type="date"
                      required
                      value={editing.draft.played_on}
                      disabled={locked}
                      onChange={(event) => play.setEdit({ played_on: event.target.value })}
                    />
                  </label>
                  <label className="play-sessions-note">
                    <span>¿Qué pasó?</span>
                    <input
                      type="text"
                      maxLength={2000}
                      autoFocus
                      value={editing.draft.note}
                      disabled={locked}
                      onChange={(event) => play.setEdit({ note: event.target.value })}
                    />
                  </label>
                  <label className="play-sessions-hours">
                    <span>Horas</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="—"
                      value={editing.draft.hours}
                      disabled={locked}
                      onChange={(event) => play.setEdit({ hours: event.target.value })}
                    />
                  </label>
                  <span className="play-sessions-edit-actions">
                    <button
                      type="submit"
                      className="icon-button"
                      aria-label="Guardar sesión"
                      title="Guardar sesión"
                      disabled={locked}
                    >
                      <Check size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Cancelar edición"
                      title="Cancelar edición"
                      disabled={busy}
                      onClick={play.cancelEdit}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </span>
                </form>
              </li>
            ) : (
              <li key={session.id}>
                <span className="play-sessions-day">
                  {sessionDayLabel(session.played_on)}
                </span>
                <span className="play-sessions-text">
                  {session.note}
                  {session.hours != null && (
                    <span className="play-sessions-hours-label">
                      {" "}
                      · {formatSessionHours(session.hours)}
                    </span>
                  )}
                </span>
                <span className="play-sessions-actions">
                  {confirmDelete === session.id ? (
                    <>
                      <button
                        type="button"
                        className="text-button danger"
                        disabled={locked}
                        onClick={async () => {
                          if (await play.remove(session.id)) setConfirmDelete("");
                        }}
                      >
                        Borrar
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => setConfirmDelete("")}
                      >
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Editar sesión del ${sessionDayLabel(session.played_on)}`}
                        title="Editar sesión"
                        disabled={locked}
                        onClick={() => {
                          setConfirmDelete("");
                          play.startEdit(session);
                        }}
                      >
                        <Pencil size={15} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Borrar sesión del ${sessionDayLabel(session.played_on)}`}
                        title="Borrar sesión"
                        disabled={locked}
                        onClick={() => setConfirmDelete(session.id)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </span>
              </li>
            ),
          )}
        </ol>
      )}
      {!online && (
        <p className="fine-print">Necesitás conexión para anotar sesiones.</p>
      )}
    </section>
  );
}
