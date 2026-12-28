"use client";
import { ChevronDown } from "lucide-react";
import { useContext, useId, useMemo, useState } from "react";
import { GameRowArtwork } from "@/features/entries/game-cover";
import { InlineEditContext } from "@/features/journal/inline/inline-context";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { JournalEntry } from "@/lib/journal/journal-types";
import {
  similarEachSide,
  similarReviews,
  typedRating,
  type ReviewedEntry,
} from "./similar-reviews";
import "./similar-reviews.css";

/** The games you scored close to a score. Pressing one opens its page. */
export function SimilarReviewsList({
  records,
  rating,
  except,
  title = "Reseñas similares",
  startsOpen = false,
  onOpen,
}: {
  records: JournalEntry[];
  rating: number;
  except?: string;
  title?: string;
  /** Until the person opens or closes it. */
  startsOpen?: boolean;
  onOpen: (entry: JournalEntry) => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [allSame, setAllSame] = useState(false);
  const { higher, same, lower } = useMemo(
    () => similarReviews(records, rating, except),
    [records, rating, except],
  );
  if (!higher.length && !same.length && !lower.length) return null;
  const open = chosen ?? startsOpen;
  const shownSame = allSame ? same : same.slice(0, similarEachSide);
  const groups: [string, ReviewedEntry[]][] = [
    ["Más alto", higher],
    ["Mismo puntaje", shownSame],
    ["Más bajo", lower],
  ];
  return (
    <section className="similar-reviews">
      <button
        type="button"
        className="similar-reviews-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setChosen(!open)}
      >
        {title}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div id={id} className="similar-reviews-groups" hidden={!open}>
        {open &&
          groups.map(
            ([label, entries]) =>
              entries.length > 0 && (
                <section key={label} aria-label={label}>
                  <h4>{label}</h4>
                  <ul>
                    {entries.map((entry) => (
                      <li key={entry.id ?? entry.sourceKey}>
                        <button
                          type="button"
                          aria-label={`${entry.title}, ${entry.rating}/100`}
                          title={entry.title}
                          onClick={() => onOpen(entry)}
                        >
                          <span className="similar-reviews-cover">
                            <GameRowArtwork cover={entry.cover} blankTitle={entry.title} />
                            <b>{entry.rating}</b>
                          </span>
                          <span className="similar-reviews-name">{entry.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {entries === shownSame && same.length > similarEachSide && (
                    <button
                      type="button"
                      className="similar-reviews-more"
                      onClick={() => setAllSame(!allSame)}
                    >
                      {allSame ? "Ver menos" : `Ver los ${same.length}`}
                    </button>
                  )}
                </section>
              ),
          )}
      </div>
    </section>
  );
}

/** The same on a game's own page. It follows the score while it is typed. */
export function GameSimilarReviews({
  entry,
  records,
  onOpen,
}: {
  entry: JournalEntry;
  records: JournalEntry[];
  onOpen: (entry: JournalEntry) => void;
}) {
  const active = useContext(InlineEditContext)?.active;
  // Phones have little room, so there it opens on its own only to compare.
  const wide = useMediaQuery("(min-width: 761px)");
  const typing = active?.entry.id === entry.id && active?.field === "rating";
  const rating = typing ? typedRating(active.value) : entry.rating;
  if (rating === null) return null;
  return (
    <SimilarReviewsList
      records={records}
      rating={rating}
      except={entry.title}
      startsOpen={wide || typing}
      onOpen={onOpen}
    />
  );
}
