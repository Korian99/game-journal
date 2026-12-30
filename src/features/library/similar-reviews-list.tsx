"use client";
import { ChevronDown } from "lucide-react";
import { useContext, useId, useMemo, useState } from "react";
import { GameRowArtwork } from "@/features/entries/game-cover";
import { InlineEditContext } from "@/features/journal/inline/inline-context";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { ScoreRuler } from "./score-ruler";
import {
  reviewedGames,
  similarEachSide,
  similarReviews,
  type ScoredGame,
} from "./similar-reviews";
import "./similar-reviews.css";

/** One person's games scored close to a score. */
export function SimilarReviewsList<Game extends ScoredGame>({
  games,
  rating,
  except,
  title = "Reseñas similares",
  startsOpen = false,
  openerOf,
}: {
  /** The latest first; the first one wins a tie. */
  games: Game[];
  rating: number;
  /** The title of the game being compared. */
  except: string;
  title?: string;
  /** Until the person opens or closes it. */
  startsOpen?: boolean;
  /** What pressing a game does. Without it the game is only shown. */
  openerOf: (game: Game) => (() => void) | undefined;
}) {
  const id = useId();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [allSame, setAllSame] = useState(false);
  const { higher, same, lower } = useMemo(
    () => similarReviews(games, rating, except),
    [games, rating, except],
  );
  if (!higher.length && !same.length && !lower.length) return null;
  const open = chosen ?? startsOpen;
  const shownSame = allSame ? same : same.slice(0, similarEachSide);
  const groups: [string, Game[]][] = [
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
            ([label, shown]) =>
              shown.length > 0 && (
                <section key={label} aria-label={label}>
                  <h4>{label}</h4>
                  <ul>
                    {shown.map((game) => (
                      <li key={game.title}>
                        <SimilarGame game={game} onOpen={openerOf(game)} />
                      </li>
                    ))}
                  </ul>
                  {shown === shownSame && same.length > similarEachSide && (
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

function SimilarGame({ game, onOpen }: { game: ScoredGame; onOpen?: () => void }) {
  const content = (
    <>
      <span className="similar-reviews-cover">
        <GameRowArtwork cover={game.cover} blankTitle={game.title} />
        <b>{game.rating}</b>
      </span>
      <span className="similar-reviews-name">{game.title}</span>
    </>
  );
  return onOpen ? (
    <button
      type="button"
      className="similar-reviews-game"
      aria-label={`${game.title}, ${game.rating}/100`}
      title={game.title}
      onClick={onOpen}
    >
      {content}
    </button>
  ) : (
    <span className="similar-reviews-game" title={game.title}>
      {content}
    </span>
  );
}

/** The same on a game's own page. While a score is typed, a ruler takes its place. */
export function GameSimilarReviews({
  entry,
  records,
  onOpen,
}: {
  entry: JournalEntry;
  records: JournalEntry[];
  onOpen: (entry: JournalEntry) => void;
}) {
  const edit = useContext(InlineEditContext);
  const active = edit?.active;
  const games = useMemo(() => reviewedGames(records), [records]);
  // Phones have little room, so there it starts closed.
  const wide = useMediaQuery("(min-width: 761px)");
  if (edit && active?.entry.id === entry.id && active?.field === "rating")
    return (
      <ScoreRuler
        entry={entry}
        games={games}
        value={active.value}
        onPick={edit.setValue}
        disabled={edit.saving}
      />
    );
  if (entry.rating === null) return null;
  return (
    <SimilarReviewsList
      games={games}
      rating={entry.rating}
      except={entry.title}
      startsOpen={wide}
      openerOf={(game) => () => onOpen(game)}
    />
  );
}
