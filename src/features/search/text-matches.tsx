import { GameCover } from "@/features/entries/game-cover";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { SearchTarget } from "./global-search";
import { excerpt, type WrittenText } from "./text-search";

/** The sentences you wrote with the words of the search. */
export function TextMatches({
  texts,
  count,
  query,
  disabled,
  onChoose,
  onShowMore,
}: {
  texts: WrittenText[];
  count: number;
  query: string;
  disabled: boolean;
  onChoose: (entry: JournalEntry, target: SearchTarget) => void;
  onShowMore: () => void;
}) {
  return (
    <section className="global-search-texts" aria-label="En tus textos">
      <p className="global-search-count" role="status">
        En tus textos · {count}
      </p>
      {texts.map(({ key, entry, where, session, text }) => (
        <button
          key={key}
          type="button"
          className="global-search-result global-search-text"
          data-search-result
          disabled={disabled}
          onClick={() => onChoose(entry, session ? "sessions" : "page")}
        >
          <span className="global-search-text-cover" aria-hidden="true">
            <GameCover cover={entry.cover} title={entry.title} />
          </span>
          <span className="global-search-result-meta">
            <span>{entry.title}</span>
            <small>{where}</small>
            <span className="global-search-excerpt">
              {excerpt(text, query).map((part, index) =>
                part.match ? <mark key={index}>{part.text}</mark> : part.text,
              )}
            </span>
          </span>
        </button>
      ))}
      {count > texts.length && (
        <button type="button" className="secondary global-search-more" onClick={onShowMore}>
          Mostrar más textos ({count - texts.length})
        </button>
      )}
    </section>
  );
}
