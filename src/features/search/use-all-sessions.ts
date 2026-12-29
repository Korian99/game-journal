import { useCallback, useEffect, useRef, useState } from "react";
import { sessionListSchema, type PlaySession } from "@/features/sessions/play-sessions";
import { apiRequest } from "@/lib/api-client";

/** Every session of the journal, read again each time the search opens. */
export function useAllSessions(open: boolean, online: boolean) {
  const [sessions, setSessions] = useState<PlaySession[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const run = useRef(0);
  const load = useCallback(async () => {
    const current = ++run.current;
    setState("loading");
    try {
      const result = await apiRequest("/api/sessions", "GET", undefined, sessionListSchema);
      if (current !== run.current) return;
      setSessions(result.sessions);
      setState("ready");
    } catch {
      // The ones read before stay, like the games do.
      if (current === run.current) setState("failed");
    }
  }, []);
  useEffect(() => {
    if (open && online) void load();
  }, [open, online, load]);
  return { sessions, state: online ? state : "ready", load };
}
