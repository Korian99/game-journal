import { formatDate } from "@/lib/journal/view-config";
import type { JournalRecord } from "@/lib/types";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { hoursProgress } from "./hours-progress";
import { InlineField } from "@/features/journal/inline/inline-field";
export function ReviewMark({
  rating,
  label = "Reseña",
  emptyLabel = "Sin reseña",
}: Pick<JournalRecord, "rating"> & { label?: string; emptyLabel?: string }) {
  return (
    <span
      className="review-mark"
      aria-label={rating == null ? emptyLabel : label + ": " + rating + "/100"}
    >
      <b>{rating ?? "—"}</b>
      <small>/100</small>
    </span>
  );
}
/** Hours played against the estimates. The numbers are already in the text. */
function HoursBar({ record }: { record: JournalEntry }) {
  const progress = hoursProgress(record.hours, record.estimated);
  if (!progress) return null;
  return (
    <span className="hours-bar" aria-hidden="true">
      <i style={{ width: progress.played + "%" }} />
      {progress.marks.map((mark, index) => (
        <u key={index} style={{ left: mark + "%" }} />
      ))}
    </span>
  );
}
export function LibraryPlaythrough({
  record,
  inline = false,
  showFinished = false,
  showProgress = false,
}: {
  record: JournalEntry;
  inline?: boolean;
  showFinished?: boolean;
  showProgress?: boolean;
}) {
  return (
    <span className="library-playthrough">
      <span>
        <span>Empecé:</span>{" "}
        {inline ? (
          <InlineField entry={record} view="library" field="started">
            {formatDate(record.started) || "—"}
          </InlineField>
        ) : (
          <span>{formatDate(record.started) || "—"}</span>
        )}
      </span>
      {showFinished && (
        <span className="library-finished">
          <span>Terminé:</span>{" "}
          {inline ? (
            <InlineField entry={record} view="library" field="finished">
              {formatDate(record.finished) || "—"}
            </InlineField>
          ) : (
            <span>{formatDate(record.finished) || "—"}</span>
          )}
        </span>
      )}
      <span className="mobile-game-hours">
        <span>Hs. jugadas:</span>{" "}
        {inline ? (
          <InlineField entry={record} view="library" field="hours">
            {record.hours == null ? "—" : record.hours + " h"}
          </InlineField>
        ) : (
          <span>{record.hours == null ? "—" : record.hours + " h"}</span>
        )}
      </span>
      <span>
        <span>Hs. estimadas:</span>{" "}
        {inline ? (
          <InlineField entry={record} view="library" field="estimated">
            {record.estimated || "—"}
          </InlineField>
        ) : (
          <span>{record.estimated || "—"}</span>
        )}
      </span>
      {showProgress && <HoursBar record={record} />}
    </span>
  );
}
