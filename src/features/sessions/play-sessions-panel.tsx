"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import {
  formatSessionHours,
  localToday,
  sessionDayLabel,
  sessionInputSchema,
  sessionListSchema,
  sessionResponseSchema,
  sessionTotals,
  sortSessions,
  type PlaySession,
} from "./play-sessions";

type Draft = { played_on: string; note: string; hours: string };

const emptyDraft = (): Draft => ({ played_on: localToday(), note: "", hours: "" });

function draftOf(session: PlaySession): Draft {
  return {
    played_on: session.played_on,
    note: session.note,
    hours:
      session.hours == null
        ? ""
        : session.hours.toLocaleString("es-AR", { maximumFractionDigits: 2 }),
  };
}

function failure(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Validates a draft; returns the first problem in Spanish, or the values. */
function check(draft: Draft) {
  const parsed = sessionInputSchema.safeParse(draft);
  return parsed.success
    ? { values: parsed.data }
    : { error: parsed.error.issues[0].message };
}

/**
 * Dated notes about a game, kept apart from its entry. Each change is saved
 * on its own, so the entry form never has to be saved for them.
 */
export function PlaySessionsPanel({
  entryId,
  online,
  disabled,
}: {
  entryId: string;
  online: boolean;
  disabled: boolean;
}) {
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const noteInput = useRef<HTMLInputElement>(null);
  const loadRun = useRef(0);

  async function load() {
    const run = ++loadRun.current;
    setState("loading");
    setError("");
    try {
      const result = await apiRequest(
        `/api/sessions?entry=${encodeURIComponent(entryId)}`,
        "GET",
        undefined,
        sessionListSchema,
      );
      if (run !== loadRun.current) return;
      setSessions(sortSessions(result.sessions));
      setState("ready");
    } catch (failed) {
      if (run !== loadRun.current) return;
      setState("failed");
      setError(failure(failed, "No se pudieron cargar las sesiones."));
    }
  }

  useEffect(() => {
    void load();
    return () => {
      loadRun.current += 1;
    };
    // Each game page loads its own sessions once.
  }, [entryId]);

  const locked = disabled || busy || !online || state !== "ready";

  async function add(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    const checked = check(draft);
    if (checked.error) {
      setError(checked.error);
      setStatus("");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { session } = await apiRequest(
        "/api/sessions",
        "POST",
        { entryId, ...checked.values },
        sessionResponseSchema,
      );
      setSessions((current) => sortSessions([...current, session]));
      // The date stays, so several sessions of one day go in quickly.
      setDraft((current) => ({ ...current, note: "", hours: "" }));
      setStatus("Sesión agregada.");
      requestAnimationFrame(() => noteInput.current?.focus());
    } catch (failed) {
      setError(failure(failed, "No se pudo guardar la sesión."));
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing || locked) return;
    const checked = check(editing.draft);
    if (checked.error) {
      setError(checked.error);
      setStatus("");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { session } = await apiRequest(
        "/api/sessions",
        "PATCH",
        { id: editing.id, ...checked.values },
        sessionResponseSchema,
      );
      setSessions((current) =>
        sortSessions(current.map((item) => (item.id === session.id ? session : item))),
      );
      setEditing(null);
      setStatus("Sesión guardada.");
    } catch (failed) {
      setError(failure(failed, "No se pudo guardar la sesión."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (locked) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await apiRequest(`/api/sessions?id=${encodeURIComponent(id)}`, "DELETE");
      setSessions((current) => current.filter((item) => item.id !== id));
      setConfirmDelete("");
      setStatus("Sesión borrada.");
    } catch (failed) {
      setError(failure(failed, "No se pudo borrar la sesión."));
    } finally {
      setBusy(false);
    }
  }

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
      <form className="play-sessions-form" onSubmit={add} aria-label="Nueva sesión">
        <label>
          <span>Fecha</span>
          <input
            type="date"
            required
            value={draft.played_on}
            disabled={locked}
            onChange={(event) =>
              setDraft((current) => ({ ...current, played_on: event.target.value }))
            }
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
            onChange={(event) =>
              setDraft((current) => ({ ...current, note: event.target.value }))
            }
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
            onChange={(event) =>
              setDraft((current) => ({ ...current, hours: event.target.value }))
            }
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
              <button type="button" className="text-button" onClick={() => void load()}>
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
                  onSubmit={saveEdit}
                  aria-label="Editar sesión"
                >
                  <label>
                    <span>Fecha</span>
                    <input
                      type="date"
                      required
                      value={editing.draft.played_on}
                      disabled={locked}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          draft: { ...editing.draft, played_on: event.target.value },
                        })
                      }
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
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          draft: { ...editing.draft, note: event.target.value },
                        })
                      }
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
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          draft: { ...editing.draft, hours: event.target.value },
                        })
                      }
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
                      onClick={() => {
                        setEditing(null);
                        setError("");
                      }}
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
                        onClick={() => void remove(session.id)}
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
                          setError("");
                          setEditing({ id: session.id, draft: draftOf(session) });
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
                        onClick={() => {
                          setEditing(null);
                          setConfirmDelete(session.id);
                        }}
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
