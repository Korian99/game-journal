import type { ComponentProps } from "react";
import { ScoreComparisonContext } from "@/features/journal/inline/inline-context";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { JournalCollectionPanel } from "@/features/journal/journal-collection-panel";
import { NotebookCollectionHeading } from "../games/notebook-library-toolbar";

export function HistoryScreenHeader({
  selectedYear,
  resultsCount,
  onAdd,
}: {
  selectedYear: string;
  resultsCount: number;
  onAdd: () => void;
}) {
  return (
    <div className="notebook-library-controls">
      <NotebookCollectionHeading
        title="Histórico"
        kicker={`${selectedYear || "Todos los años"} · ${resultsCount} ${resultsCount === 1 ? "juego" : "juegos"}`}
        onAdd={onAdd}
      />
    </div>
  );
}

export function HistoryScreen({
  collection,
  records,
}: {
  collection: Omit<ComponentProps<typeof JournalCollectionPanel>, "view">;
  /** The whole journal, without the filters of the list. */
  records: JournalEntry[];
}) {
  return (
    <ScoreComparisonContext.Provider value={records}>
      <JournalCollectionPanel {...collection} view="journal" />
    </ScoreComparisonContext.Provider>
  );
}
