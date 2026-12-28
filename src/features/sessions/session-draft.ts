import { apiRequest } from "@/lib/api-client";
import {
  localToday,
  sessionInputSchema,
  sessionResponseSchema,
  type PlaySession,
} from "./play-sessions";

/** What is typed about a session, before it is checked. */
export type SessionDraft = { played_on: string; note: string; hours: string };

export const emptyDraft = (): SessionDraft => ({
  played_on: localToday(),
  note: "",
  hours: "",
});

/** Whether something was typed. The date alone does not count: it starts filled in. */
export const draftTyped = (draft: SessionDraft) =>
  !!draft.note.trim() || !!draft.hours.trim();

/** Validates a draft; returns the first problem in Spanish, or the values. */
export function checkDraft(draft: SessionDraft) {
  const parsed = sessionInputSchema.safeParse(draft);
  return parsed.success
    ? { values: parsed.data }
    : { error: parsed.error.issues[0].message };
}

export function sessionFailure(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

type Added = (session: PlaySession) => void;
const listeners = new Set<Added>();

/** Tells about every session added, also from outside the game's own page. */
export function onSessionAdded(listener: Added) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function addSession(
  entryId: string,
  values: NonNullable<ReturnType<typeof checkDraft>["values"]>,
) {
  const { session } = await apiRequest(
    "/api/sessions",
    "POST",
    { entryId, ...values },
    sessionResponseSchema,
  );
  listeners.forEach((listener) => listener(session));
  return session;
}
