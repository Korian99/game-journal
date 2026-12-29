import { ArrowRight } from "lucide-react";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { releaseLabel } from "@/lib/releases";
import { gameLength } from "./profiles";
import { LengthLabel } from "./suggestion-profiles";
import { StartButton } from "./start-button";
import type { GameSuggestion } from "./suggestions";

export function SuggestionQueue({
  items,
  online,
  blocked,
  savingId,
  onView,
  onStart,
}: {
  items: GameSuggestion[];
  online: boolean;
  blocked: boolean;
  savingId: string | null;
  onView: (entry: JournalEntry) => void;
  onStart: (entry: JournalEntry) => void;
}) {
  const hours = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
  return (
    <ol className="suggestion-queue" aria-label="Próximos juegos">
      {items.map(({ entry, estimatedHours, platforms, releaseUncertain }, index) => {
        const priority = String(entry.priority ?? "").trim();
        const release = releaseLabel(entry);
        return (
          <li key={entry.gameId ?? entry.id}>
            <span className="suggestion-queue-number">{index + 1}</span>
            <div>
              <h2>{entry.title}</h2>
              <small className="muted">
                {[
                  estimatedHours !== null && hours.format(estimatedHours) + " h",
                  platforms.join(", ") || "Consola sin confirmar",
                  priority ? "Prioridad " + priority : "Sin prioridad",
                  entry.status === "paused" && "En pausa",
                  releaseUncertain &&
                    "Lanzamiento por confirmar" +
                      (release === "Sin fecha" ? "" : ": " + release),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            <LengthLabel length={gameLength(estimatedHours)} />
            {index === 0 ? (
              <StartButton
                entry={entry}
                disabled={blocked || !online || !!savingId}
                saving={savingId === entry.id}
                onStart={onStart}
              />
            ) : (
              <button
                className="secondary"
                disabled={blocked || !!savingId}
                aria-label={"Ver juego " + entry.title}
                onClick={() => onView(entry)}
              >
                Ver juego
                <ArrowRight size={15} />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
