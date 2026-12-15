import { useId } from "react";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { GameRowArtwork } from "@/features/entries/game-cover";

/** Covers shown for one month. The rest are added up below them. */
const maxCovers = 4;

/** The covers of the games finished in each month, above their count. */
export function FinishedCoversChart({
  title,
  description,
  months,
  empty,
}: {
  title: string;
  description: string;
  months: { label: string; games: JournalEntry[] }[];
  empty: string;
}) {
  const titleId = useId();
  return (
    <article className="panel stats-chart">
      <h2 id={titleId}>{title}</h2>
      <p className="muted">{description}</p>
      {months.every(({ games }) => !games.length) ? (
        <p className="muted">{empty}</p>
      ) : (
        <ol className="stats-covers" aria-labelledby={titleId}>
          {months.map(({ label, games }) => (
            <li key={label}>
              <span className="stats-covers-stack" aria-hidden="true">
                {games.length > maxCovers && (
                  <span className="stats-covers-more">+{games.length - maxCovers}</span>
                )}
                {games.slice(0, maxCovers).map((game) => (
                  <span key={game.id ?? game.sourceKey} title={game.title}>
                    <GameRowArtwork cover={game.cover} blankTitle={game.title} />
                  </span>
                ))}
              </span>
              <span className={"stats-covers-count" + (games.length ? "" : " stats-bar-zero")}>
                {games.length}
              </span>
              <span className="stats-bar-label">{label}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/** A bar for each label. Every bar shows its count, so it also reads as a list. */
export function StatisticsChart({
  title,
  description,
  bars,
  empty,
}: {
  title: string;
  description: string;
  bars: { label: string; count: number }[];
  empty: string;
}) {
  const titleId = useId();
  const highest = Math.max(...bars.map((bar) => bar.count));
  return (
    <article className="panel stats-chart">
      <h2 id={titleId}>{title}</h2>
      <p className="muted">{description}</p>
      {highest === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ol aria-labelledby={titleId}>
          {bars.map((bar) => (
            <li key={bar.label}>
              <span className="stats-bar-track">
                <span className={bar.count ? undefined : "stats-bar-zero"}>{bar.count}</span>
                <span
                  className="stats-bar"
                  aria-hidden="true"
                  style={{ height: (bar.count / highest) * 124 }}
                />
              </span>
              <span className="stats-bar-label">{bar.label}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}
