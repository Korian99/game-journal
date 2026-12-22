import { useRef, useState } from "react";
import type { OfferTargetUpdate } from "@/features/stores/target-draft";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { recordsResponseSchema, saveResponseSchema } from "@/lib/contracts";
import { findDuplicates } from "@/lib/journal/duplicates";
import type { JournalEntry, PerformJournalAction } from "@/lib/journal/journal-types";
import type { Offer } from "@/lib/types";
import { recordSchema } from "@/lib/validation";

type Duplicate = {
  candidate: JournalEntry;
  matches: JournalEntry[];
  offerTargets: OfferTargetUpdate[];
};

/** Saves an entry. When it looks like another game, it waits for the person to choose. */
export function useEntrySaving({
  records,
  offers,
  performAction,
  setError,
  onSaved,
}: {
  records: JournalEntry[];
  offers: Offer[];
  performAction: PerformJournalAction;
  setError: (error: string) => void;
  onSaved: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const inFlight = useRef(false);

  async function send(
    candidate: JournalEntry,
    offerTargets: OfferTargetUpdate[],
    allowDuplicate: boolean,
  ) {
    if (inFlight.current) return;
    if (!navigator.onLine) return setError("Necesitás conexión para guardar.");
    const matches =
      candidate.gameId || allowDuplicate
        ? []
        : findDuplicates(candidate, records, offers);
    if (matches.length) return setDuplicate({ candidate, matches, offerTargets });
    inFlight.current = true;
    setSaving(true);
    try {
      const saved = await performAction(async () => {
        try {
          return await apiRequest(
            "/api/records",
            "POST",
            { ...recordSchema.parse(candidate), allowDuplicate, offerTargets },
            saveResponseSchema,
          );
        } catch (failure) {
          // The server knows about games that are not on this screen yet.
          if (failure instanceof ApiRequestError && failure.code === "DUPLICATE") {
            const result = recordsResponseSchema.shape.records.safeParse(
              (failure.details as { matches?: unknown })?.matches,
            );
            if (result.success)
              setDuplicate({ candidate, matches: result.data, offerTargets });
          }
          throw failure;
        }
      }, "Entrada guardada.");
      if (!saved) return;
      setDuplicate(null);
      onSaved();
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return {
    saving,
    save: (entry: JournalEntry, offerTargets: OfferTargetUpdate[] = []) =>
      send(entry, offerTargets, false),
    duplicate,
    dismissDuplicate: () => setDuplicate(null),
    /** Keeps both games. */
    async saveAnyway() {
      if (duplicate) await send(duplicate.candidate, duplicate.offerTargets, true);
    },
    /** Turns the entry into another playthrough of a game that was already there. */
    async saveAsReplayOf(record: JournalEntry) {
      if (!duplicate) return;
      await send(
        {
          ...duplicate.candidate,
          id: undefined,
          gameId: record.gameId,
          updated_at: undefined,
        },
        duplicate.offerTargets,
        true,
      );
    },
  };
}
