import { LoaderCircle, Play, RotateCcw } from "lucide-react";
import type { JournalEntry } from "@/lib/journal/journal-types";

export function StartButton({
  entry,
  disabled,
  saving,
  onStart,
}: {
  entry: JournalEntry;
  disabled: boolean;
  saving: boolean;
  onStart: (entry: JournalEntry) => void;
}) {
  const label = entry.status === "paused" ? "Retomar" : "Empezar";
  return (
    <button
      className="primary"
      disabled={disabled}
      aria-label={label + " " + entry.title}
      onClick={() => onStart(entry)}
    >
      {saving ? (
        <LoaderCircle size={15} className="save-spinner" />
      ) : entry.status === "paused" ? (
        <RotateCcw size={15} />
      ) : (
        <Play size={15} />
      )}{" "}
      {saving ? "Guardando…" : label}
    </button>
  );
}
