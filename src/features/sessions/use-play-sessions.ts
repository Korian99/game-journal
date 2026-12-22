import { useEffect, useEffectEvent, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import {
  localToday,
  sessionInputSchema,
  sessionListSchema,
  sessionResponseSchema,
  sortSessions,
  type PlaySession,
} from "./play-sessions";

export type SessionDraft = { played_on: string; note: string; hours: string };

const emptyDraft = (): SessionDraft => ({
  played_on: localToday(),
  note: "",
  hours: "",
});

function draftOf(session: PlaySession): SessionDraft {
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
function check(draft: SessionDraft) {
  const parsed = sessionInputSchema.safeParse(draft);
  return parsed.success
    ? { values: parsed.data }
    : { error: parsed.error.issues[0].message };
}

/**
 * The play sessions of an entry and what is being typed about them. The entry
 * editor keeps this, not the Sesiones tab, so the text survives the dialogs
 * that take the form's place. They load the first time the tab opens.
 */
export function usePlaySessions(entryId: string | undefined, open: boolean) {
  const [visited, setVisited] = useState(false);
  if (open && !visited) setVisited(true);
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [draft, setDraft] = useState<SessionDraft>(emptyDraft);
  const [editing, setEditing] = useState<{
    id: string;
    saved: SessionDraft;
    draft: SessionDraft;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const loadRun = useRef(0);

  async function load() {
    if (!entryId) return;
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

  const loadOnOpen = useEffectEvent(load);
  useEffect(() => {
    if (!visited) return;
    void loadOnOpen();
    return () => {
      loadRun.current += 1;
    };
    // Each game page loads its own sessions once.
  }, [entryId, visited]);

  /** Runs one change; false when it failed, with the reason in `error`. */
  async function change(action: () => Promise<string>, fallback: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      setStatus(await action());
      return true;
    } catch (failed) {
      setError(failure(failed, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function refuse(problem: string) {
    setError(problem);
    setStatus("");
    return false;
  }

  async function add() {
    const checked = check(draft);
    if (checked.error) return refuse(checked.error);
    return change(async () => {
      const { session } = await apiRequest(
        "/api/sessions",
        "POST",
        { entryId, ...checked.values },
        sessionResponseSchema,
      );
      setSessions((current) => sortSessions([...current, session]));
      // The date stays, so several sessions of one day go in quickly.
      setDraft((current) => ({ ...current, note: "", hours: "" }));
      return "Sesión agregada.";
    }, "No se pudo guardar la sesión.");
  }

  async function saveEdit() {
    if (!editing) return true;
    const checked = check(editing.draft);
    if (checked.error) return refuse(checked.error);
    return change(async () => {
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
      return "Sesión guardada.";
    }, "No se pudo guardar la sesión.");
  }

  function remove(id: string) {
    return change(async () => {
      await apiRequest(`/api/sessions?id=${encodeURIComponent(id)}`, "DELETE");
      setSessions((current) => current.filter((item) => item.id !== id));
      return "Sesión borrada.";
    }, "No se pudo borrar la sesión.");
  }

  // The date alone does not count: it is filled in from the start.
  const typed = !!draft.note.trim() || !!draft.hours.trim();
  const edited =
    !!editing && JSON.stringify(editing.draft) !== JSON.stringify(editing.saved);

  return {
    visited,
    sessions,
    state,
    draft,
    editing,
    busy,
    error,
    status,
    load,
    setDraft: (change: Partial<SessionDraft>) =>
      setDraft((current) => ({ ...current, ...change })),
    startEdit: (session: PlaySession) => {
      if (edited) {
        refuse("Guardá o cancelá la sesión que estás editando.");
        return;
      }
      setError("");
      setEditing({ id: session.id, saved: draftOf(session), draft: draftOf(session) });
    },
    setEdit: (change: Partial<SessionDraft>) =>
      setEditing(
        (current) =>
          current && { ...current, draft: { ...current.draft, ...change } },
      ),
    cancelEdit: () => {
      setEditing(null);
      setError("");
    },
    add,
    saveEdit,
    remove,
    /** Whether something typed here has not been saved. */
    pending: typed || edited,
    /** Saves what was typed; false when something could not be saved. */
    savePending: async () =>
      (!edited || (await saveEdit())) && (!typed || (await add())),
  };
}

export type PlaySessions = ReturnType<typeof usePlaySessions>;
