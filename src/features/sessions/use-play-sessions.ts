import { useEffect, useEffectEvent, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import {
  sessionListSchema,
  sessionResponseSchema,
  sortSessions,
  type PlaySession,
} from "./play-sessions";
import {
  addSession,
  checkDraft,
  draftTyped,
  emptyDraft,
  onSessionAdded,
  sessionFailure,
  type SessionDraft,
} from "./session-draft";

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
      setError(sessionFailure(failed, "No se pudieron cargar las sesiones."));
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

  // Sessions are also added from the bar at the top, over this page.
  const showAdded = useEffectEvent((session: PlaySession) => {
    if (!visited || session.entry_id !== entryId) return;
    if (state === "ready")
      setSessions((current) => sortSessions([...current, session]));
    // A list that is still loading may have been read before this session.
    else void load();
  });
  useEffect(() => onSessionAdded((session) => showAdded(session)), []);

  /** Runs one change; false when it failed, with the reason in `error`. */
  async function change(action: () => Promise<string>, fallback: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      setStatus(await action());
      return true;
    } catch (failed) {
      setError(sessionFailure(failed, fallback));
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
    if (!entryId) return false;
    const checked = checkDraft(draft);
    if (!checked.values) return refuse(checked.error);
    return change(async () => {
      await addSession(entryId, checked.values);
      // The date stays, so several sessions of one day go in quickly.
      setDraft((current) => ({ ...current, note: "", hours: "" }));
      return "Sesión agregada.";
    }, "No se pudo guardar la sesión.");
  }

  async function saveEdit() {
    if (!editing) return true;
    const checked = checkDraft(editing.draft);
    if (!checked.values) return refuse(checked.error);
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

  const typed = draftTyped(draft);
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
