import { useId } from "react";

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
