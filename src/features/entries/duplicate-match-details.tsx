import type { JournalEntry } from "@/lib/journal/journal-types";
import { getOwnershipInfo } from "@/lib/journal/ownership";
import { formatDate } from "@/lib/journal/view-config";
import { releaseLabel } from "@/lib/releases";
import { statuses } from "@/lib/types";
import { GameCover } from "./game-cover";

const summary = (record: JournalEntry) =>
  [
    statuses[record.status],
    record.device || record.platforms || "Sin plataforma",
    record.period,
  ]
    .filter(Boolean)
    .join(" · ");

/** What the journal already knows about a game, leaving out empty fields. */
export function DuplicateMatchDetails({
  record,
  otherPlaythroughs,
}: {
  record: JournalEntry;
  otherPlaythroughs: JournalEntry[];
}) {
  const pending = record.status === "wishlist" || record.status === "upcoming";
  const facts = [
    ["Lanzamiento", pending ? releaseLabel(record) : ""],
    ["Hype", pending ? record.hype.trim() : ""],
    ["Prioridad", pending ? String(record.priority ?? "").trim() : ""],
    ["Acceso", getOwnershipInfo(record.ownership).label],
    ["Empecé", formatDate(record.started)],
    ["Terminé", formatDate(record.finished)],
    ["Hs. jugadas", record.hours == null ? "" : record.hours + " h"],
    ["Reseña", record.rating == null ? "" : record.rating + "/100"],
    ["Impresiones", record.impression.trim()],
  ].filter(([, value]) => value && value !== "—");
  return (
    <div className="duplicate-match-details">
      <GameCover cover={record.cover} title={record.title} />
      <div>
        <strong>{record.title}</strong>
        <small>{summary(record)}</small>
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {otherPlaythroughs.length > 0 && (
          <div className="duplicate-match-others">
            <span>
              {otherPlaythroughs.length === 1
                ? "También tenés otra partida:"
                : `También tenés otras ${otherPlaythroughs.length} partidas:`}
            </span>
            <ul>
              {otherPlaythroughs.map((other) => (
                <li key={other.id}>{summary(other)}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
