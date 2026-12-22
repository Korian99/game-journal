import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { JournalEntry, PerformJournalAction } from "@/lib/journal/journal-types";

const undoTime = 10_000;

/** Moves entries to Papelera, and offers to bring back the last one for a while. */
export function useEntryRemoval({
  online,
  performAction,
  removeRecord,
  setError,
}: {
  online: boolean;
  performAction: PerformJournalAction;
  removeRecord: (id: string) => void;
  setError: (error: string) => void;
}) {
  const [removed, setRemoved] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!removed) return;
    const timeout = window.setTimeout(() => setRemoved(null), undoTime);
    return () => window.clearTimeout(timeout);
  }, [removed]);
  return {
    canUndo: !!removed,
    /** `beforeLeaving` runs once it is deleted, while the lists still show it. */
    async remove(entry: JournalEntry, beforeLeaving?: () => void) {
      const { id, updated_at } = entry;
      if (!id) return false;
      if (!online) {
        setError("Eliminar requiere conexión.");
        return false;
      }
      const done = await performAction(async () => {
        await apiRequest("/api/records", "DELETE", { id, expected: updated_at });
        beforeLeaving?.();
        removeRecord(id);
      });
      if (done) setRemoved({ id });
      return done;
    },
    async undo() {
      if (!removed) return;
      const restored = await performAction(
        () => apiRequest("/api/trash", "PATCH", { id: removed.id }),
        "Entrada restaurada.",
      );
      if (restored) setRemoved(null);
    },
    forgetUndo: () => setRemoved(null),
  };
}
