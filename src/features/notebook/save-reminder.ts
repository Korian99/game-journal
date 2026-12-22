import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { saveResponseSchema } from "@/lib/contracts";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { recordSchema } from "@/lib/validation";

/**
 * Saves only the reminder of a game in progress. `previous` is the text the
 * draft started from, so a reminder that changed elsewhere is never replaced.
 * Each failure is an Error whose message can be shown.
 */
export async function saveReminder(
  { id, reminder, previous }: { id: string; reminder: string; previous: string },
  journal: {
    getRecord: (id: string) => JournalEntry | undefined;
    acceptRecord: (entry: JournalEntry) => void;
    refreshRecords: () => Promise<unknown>;
    /** The same game has another unsaved change on the screen. */
    isBeingEdited: (id: string) => boolean;
  },
) {
  const entry = journal.getRecord(id);
  if (!entry?.updated_at || entry.status !== "playing")
    throw Error("Esta partida ya no está en curso.");
  if (!navigator.onLine) throw Error("Necesitás conexión para guardar.");
  if (journal.isBeingEdited(id))
    throw Error(
      "Guardá o cancelá la edición actual antes de guardar el recordatorio.",
    );
  if ((entry.reminder ?? "") !== previous)
    throw Error("El recordatorio cambió. Elegí cuál conservar.");

  const candidate = recordSchema.safeParse({ ...entry, reminder });
  if (!candidate.success) {
    if (candidate.error.issues.some((issue) => issue.path[0] === "reminder"))
      throw Error("El recordatorio admite hasta 5.000 caracteres. Acortá el texto.");
    throw Error("No se pudo guardar el recordatorio de esta partida.");
  }
  try {
    const { record } = await apiRequest(
      "/api/records",
      "POST",
      candidate.data,
      saveResponseSchema,
    );
    if (record?.id !== id || !record.updated_at || record.reminder !== reminder)
      throw new ApiRequestError(
        "No se pudo confirmar el recordatorio. Volvé a intentarlo.",
        200,
        "INVALID_RESPONSE",
      );
    journal.acceptRecord(record);
  } catch (failure) {
    if (failure instanceof ApiRequestError) {
      // It may have been saved even though the answer did not arrive.
      if (["CONFLICT", "NETWORK", "INVALID_RESPONSE"].includes(failure.code)) {
        await journal.refreshRecords();
        if (journal.getRecord(id)?.reminder === reminder) return;
      }
      if (failure.code === "CONFLICT")
        throw Error(
          "La partida cambió. Revisá el recordatorio y volvé a intentarlo.",
          { cause: failure },
        );
    }
    throw failure;
  }
}
