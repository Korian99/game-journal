import { InlineField } from "./inline/inline-field";
import type { JournalView } from "@/features/journal/journal-location";
import type { JournalEntry } from "@/lib/journal/journal-types";

export function GameComments({
  entry,
  inlineView,
}: {
  entry: JournalEntry;
  inlineView?: JournalView;
}) {
  return (
    <span
      className="game-comments"
      role="note"
      aria-label={"Comentarios adicionales de " + entry.title}
    >
      <span className="game-comments-label">Comentarios adicionales</span>
      {inlineView ? (
        <InlineField entry={entry} view={inlineView} field="review_details">
          <span className="game-comments-text">{entry.review_details}</span>
        </InlineField>
      ) : (
        <span className="game-comments-text">{entry.review_details}</span>
      )}
    </span>
  );
}
