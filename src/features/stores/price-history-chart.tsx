import { useState } from "react";
import type { PriceHistory } from "@/lib/contracts";
import { formatDateTime } from "@/lib/journal/view-config";
import { formatPrice } from "./format-offer-price";

const day = (value: string) => formatDateTime(value).split(",")[0];

/** Draws each price until the next change. Expects the newest change first. */
export function PriceHistoryChart({ history }: { history: PriceHistory }) {
  const [now] = useState(() => Date.now());
  const current = history[0];
  // Amounts in another currency are not comparable. The list keeps them.
  const quotes = history
    .filter((quote) => quote.currency === current.currency)
    .reverse();
  const lowest = quotes.reduce((low, quote) =>
    quote.price < low.price ? quote : low,
  );
  const highest = Math.max(...quotes.map((quote) => quote.price));
  const start = Date.parse(quotes[0].created_at);
  const span = Math.max(now - start, 1);
  const x = (quote: PriceHistory[number]) =>
    Math.min(100, ((Date.parse(quote.created_at) - start) / span) * 100);
  const y = (price: number) => 100 - (highest ? (price / highest) * 100 : 0);
  const line = quotes
    .map((quote, index) =>
      index
        ? `H${x(quote)}V${y(quote.price)}`
        : `M0 ${y(quote.price)}`,
    )
    .join("");
  const money = (price: number) => formatPrice(price, current.currency);
  return (
    <>
      <p className="price-chart-summary">
        <span>
          Ahora <strong>{money(current.price)}</strong>
        </span>{" "}
        <span>
          Mínimo registrado <strong>{money(lowest.price)}</strong> ·{" "}
          {day(lowest.created_at)}
        </span>
      </p>
      <div
        className="price-chart"
        role="img"
        aria-label={`Precio desde el ${day(quotes[0].created_at)} hasta hoy`}
      >
        <span className="price-chart-highest">{money(highest)}</span>
        <div className="price-chart-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={line + "H100"} vectorEffect="non-scaling-stroke" />
          </svg>
          <span
            className="price-chart-lowest"
            style={{ left: x(lowest) + "%", top: y(lowest.price) + "%" }}
          />
        </div>
        <span className="price-chart-dates">
          <span>{day(quotes[0].created_at)}</span>
          <span>Hoy</span>
        </span>
      </div>
      <details>
        <summary>
          {history.length === 1
            ? "Ver el precio registrado"
            : `Ver los ${history.length} cambios`}
        </summary>
        <ul>
          {history.map((quote) => (
            <li key={quote.id}>
              {formatDateTime(quote.created_at)} · {quote.currency}{" "}
              {quote.price} · {quote.discount}% OFF
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
