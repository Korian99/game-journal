import type { KeyboardEventHandler, RefObject } from "react";
import { ArrowDownLeft, Plus } from "lucide-react";
import { GameCover } from "@/features/entries/game-cover";
import { effectiveCoverUrl } from "@/lib/covers";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { formatDate } from "@/lib/dates";
import { statuses } from "@/lib/types";
import type { SearchTarget } from "./global-search";
import type { SearchGroup } from "./search";
import { TextMatches } from "./text-matches";
import { minTextQuery, type WrittenText } from "./text-search";

export function GlobalSearchResults({
  ready,
  hasQuery,
  failed,
  groupCount,
  total,
  visible,
  moreCount,
  disabled,
  resultsRef,
  onKeyDown,
  storeQuery,
  online,
  onChoose,
  onAdd,
  onShowMore,
  query,
  texts,
  textCount,
  sessionsState,
  onRetrySessions,
  onShowMoreTexts,
}: {
  ready: boolean;
  hasQuery: boolean;
  failed: boolean;
  groupCount: number;
  total: number;
  visible: SearchGroup[];
  moreCount: number;
  disabled: boolean;
  resultsRef: RefObject<HTMLDivElement | null>;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
  storeQuery: string;
  online: boolean;
  onChoose: (entry: JournalEntry, target: SearchTarget) => void;
  onAdd: () => void;
  onShowMore: () => void;
  query: string;
  /** What you wrote with those words, already cut to the ones to show. */
  texts: WrittenText[];
  textCount: number;
  sessionsState: "loading" | "ready" | "failed";
  onRetrySessions: () => void;
  onShowMoreTexts: () => void;
}) {
  const searchesTexts = ready && query.trim().length >= minTextQuery;
  const waiting = searchesTexts && sessionsState === "loading";
  return (
    <>
      {ready && !hasQuery && (
        <p className="global-search-empty">
          Buscá entre todos tus juegos y lo que escribiste de ellos, sin los
          filtros de la lista.
        </p>
      )}
      {ready && hasQuery && !groupCount && !textCount && !waiting && (
        <p className="global-search-empty">No hay coincidencias.</p>
      )}
      {failed && (
        <p role="alert" className="error">
          La partida ya no está disponible. Volvé a buscar.
        </p>
      )}
      {groupCount > 0 && (
        <p className="global-search-count" role="status">
          {groupCount} {groupCount === 1 ? "juego" : "juegos"} · {total}{" "}
          {total === 1 ? "partida" : "partidas"}
        </p>
      )}
      <div
        ref={resultsRef}
        className="global-search-results"
        onKeyDown={onKeyDown}
      >
        {visible.map((group) => (
          <section className="global-search-group" key={group.key}>
            <div className="global-search-group-heading">
              <GameCover
                cover={
                  group.entries.find((entry) => effectiveCoverUrl(entry.cover))
                    ?.cover
                }
                title={group.title}
              />
              <h3>{group.title}</h3>
            </div>
            {group.entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="global-search-result"
                data-search-result
                disabled={disabled}
                aria-label={[
                  "Abrir partida",
                  entry.title,
                  statuses[entry.status],
                  entry.device || entry.platforms || "Sin consola",
                  entry.period,
                  formatDate(entry.started),
                  formatDate(entry.finished),
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => onChoose(entry, "list")}
              >
                <span className={"status " + entry.status}>
                  {statuses[entry.status]}
                </span>
                <span className="global-search-result-meta">
                  <span>
                    {entry.device || entry.platforms || "Sin consola"}
                  </span>
                  <small>
                    {[
                      entry.period,
                      entry.started
                        ? "Empecé: " + formatDate(entry.started)
                        : "",
                      entry.finished
                        ? "Terminé: " + formatDate(entry.finished)
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Sin período registrado"}
                  </small>
                </span>
                <ArrowDownLeft size={15} aria-hidden="true" />
              </button>
            ))}
          </section>
        ))}
        {moreCount > 0 && (
          <button
            type="button"
            className="secondary global-search-more"
            onClick={onShowMore}
          >
            Mostrar más partidas ({moreCount})
          </button>
        )}
        {ready && textCount > 0 && (
          <TextMatches
            texts={texts}
            count={textCount}
            query={query}
            disabled={disabled}
            onChoose={onChoose}
            onShowMore={onShowMoreTexts}
          />
        )}
        {waiting && (
          <p className="global-search-notice" role="status">
            Buscando en tus sesiones…
          </p>
        )}
        {searchesTexts && sessionsState === "failed" && (
          <p className="global-search-notice error" role="alert">
            No se pudo buscar en tus sesiones.{" "}
            <button type="button" className="text-button" onClick={onRetrySessions}>
              Reintentar
            </button>
          </p>
        )}
        {ready && storeQuery.length >= 2 && (
          <button
            type="button"
            className="global-search-result global-search-add"
            data-search-add
            disabled={disabled || !online}
            onClick={onAdd}
          >
            <Plus size={16} aria-hidden="true" />
            <span className="global-search-result-meta">
              <span>Buscar «{storeQuery}» en Steam o Nintendo</span>
              <small>Para agregarlo como juego nuevo</small>
            </span>
          </button>
        )}
      </div>
    </>
  );
}
