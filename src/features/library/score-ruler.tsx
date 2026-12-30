"use client";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChevronDown } from "lucide-react";
import { GameRowArtwork } from "@/features/entries/game-cover";
import type { JournalEntry } from "@/lib/journal/journal-types";
import {
  gamesByScore,
  reviewedGames,
  typedRating,
  type ReviewedEntry,
  type ScoredGame,
} from "./similar-reviews";
import "./similar-reviews.css";
import "./score-ruler.css";

const scores = Array.from({ length: 101 }, (_, score) => score);
const coversPerScore = 3;

/**
 * The score to show while it is typed. It waits a moment, so that typing 86
 * doesn't stop at 8, and keeps the last score while the field is empty.
 */
function useSettledRating(value: string) {
  const [settled, setSettled] = useState(() => typedRating(value));
  useEffect(() => {
    const rating = typedRating(value);
    if (rating === null) return;
    const timer = window.setTimeout(() => setSettled(rating), 180);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

/** The covers on a score, its mark on the ruler and its number. */
function ScorePile({ score, pile }: { score: number; pile: ScoredGame[] }) {
  return (
    <>
      <span className="score-ruler-pile">
        {pile.slice(0, coversPerScore).map((game, index) => (
          <span
            className="score-ruler-cover"
            key={game.title}
            style={{ "--depth": index } as CSSProperties}
          >
            <GameRowArtwork cover={game.cover} blankTitle={game.title} />
          </span>
        ))}
        {pile.length > coversPerScore && <em>+{pile.length - coversPerScore}</em>}
      </span>
      <i aria-hidden="true" />
      <small>{score}</small>
    </>
  );
}

type RulerProps = {
  entry: JournalEntry;
  /** The latest first; the first one is on top of its pile. */
  games: ReviewedEntry[];
  /** The score as it is typed. */
  value: string;
  onPick: (value: string) => void;
  disabled?: boolean;
};

/** A ruler with your games piled on their scores. It slides to the score being typed. */
export function ScoreRuler({ entry, games, value, onPick, disabled }: RulerProps) {
  const rating = useSettledRating(value);
  const piles = useMemo(() => gamesByScore(games, entry.title), [games, entry.title]);
  if (rating === null || !piles.size) return null;
  const current = Math.round(rating);
  const same = piles.get(current) ?? [];
  return (
    <div className="score-ruler" role="group" aria-label="Tus juegos con puntajes cercanos">
      <div className="score-ruler-window">
        <div className="score-ruler-track" style={{ "--score": rating } as CSSProperties}>
          {scores.map((score) => {
            const pile = piles.get(score) ?? [];
            return (
              <button
                type="button"
                key={score}
                // The score is typed; the ruler is a shortcut for the pointer.
                tabIndex={-1}
                className={"score-ruler-score" + (score === current ? " is-current" : "")}
                style={{ "--at": score } as CSSProperties}
                aria-label={`Poner ${score}`}
                title={pile.map(({ title }) => title).join("\n") || undefined}
                disabled={disabled}
                // Keeps typing in the field.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onPick(String(score))}
              >
                <ScorePile score={score} pile={pile} />
              </button>
            );
          })}
        </div>
        <span className="score-ruler-game" aria-hidden="true">
          <GameRowArtwork cover={entry.cover} blankTitle={entry.title} />
        </span>
      </div>
      <p aria-live="polite">
        {same.length ? (
          <>
            {same.length} {same.length === 1 ? "juego" : "juegos"} con {current}:{" "}
            <b>{same.map(({ title }) => title).join(", ")}</b>
          </>
        ) : (
          `Todavía no tenés juegos con ${current}`
        )}
      </p>
    </div>
  );
}

/** The ruler beside a score in a list, over the games around it. */
export function FloatingScoreRuler({
  records,
  ...props
}: Omit<RulerProps, "games"> & { records: JournalEntry[] }) {
  const root = useRef<HTMLDivElement>(null);
  const games = useMemo(() => reviewedGames(records), [records]);
  const [place, setPlace] = useState({ above: false, shift: 0 });
  const shown = typedRating(props.value) !== null;
  useLayoutEffect(() => {
    const box = root.current?.getBoundingClientRect();
    const mark = root.current?.parentElement?.getBoundingClientRect();
    if (!box || !mark) return;
    // The ruler has its full height only once there is a score to show.
    const height = 250;
    const [topBar, editBar] = [70, 80];
    setPlace({
      above:
        mark.bottom + height + editBar > window.innerHeight && mark.top > height + topBar,
      shift: Math.min(0, window.innerWidth - 24 - mark.left - box.width),
    });
  }, [shown]);
  return (
    <div
      ref={root}
      className={"score-ruler-floating" + (place.above ? " is-above" : "")}
      style={{ marginLeft: place.shift }}
    >
      <ScoreRuler {...props} games={games} />
    </div>
  );
}

/** The scores to look at: a little past the lowest and the highest. */
function scoresAround(used: number[]) {
  const from = Math.max(0, Math.min(...used) - 3);
  const to = Math.min(100, Math.max(...used) + 3);
  return scores.slice(from, to + 1);
}

type ReviewsRulerProps<Game extends ScoredGame> = {
  /** The scored game, which stays marked at its score. */
  game: ScoredGame;
  /** One person's games. The first one is on top of its pile. */
  games: Game[];
  title: string;
  /** What pressing a game's name does. Without it the name is only shown. */
  openerOf: (game: Game) => (() => void) | undefined;
};

/** A review that already has its score, on a ruler to look around in. It starts closed. */
export function ReviewsRuler<Game extends ScoredGame>({
  title,
  ...props
}: ReviewsRulerProps<Game>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { games, game } = props;
  const piles = useMemo(() => gamesByScore(games, game.title), [games, game.title]);
  if (!piles.size) return null;
  return (
    <section className="reviews-ruler">
      <button
        type="button"
        className="similar-reviews-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {title}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open}>
        {open && <BrowsingRuler {...props} piles={piles} label={title} />}
      </div>
    </section>
  );
}

function BrowsingRuler<Game extends ScoredGame>({
  game,
  piles,
  label,
  openerOf,
}: Omit<ReviewsRulerProps<Game>, "title" | "games"> & {
  piles: Map<number, Game[]>;
  label: string;
}) {
  const view = useRef<HTMLDivElement>(null);
  const own = Math.round(game.rating);
  const [current, setCurrent] = useState(own);
  const shown = scoresAround([own, ...piles.keys()]);
  const same = piles.get(current) ?? [];
  function center(score: number, behavior: ScrollBehavior) {
    const node = view.current?.querySelector<HTMLElement>(`[data-score="${score}"]`);
    if (!view.current || !node) return;
    view.current.scrollTo({
      left: node.offsetLeft + node.offsetWidth / 2 - view.current.clientWidth / 2,
      behavior,
    });
  }
  useLayoutEffect(() => center(own, "instant"), [own]);
  return (
    <div className="score-ruler is-browsing" role="group" aria-label={label}>
      <div className="score-ruler-window" ref={view}>
        <div className="score-ruler-scale">
          {shown.map((score) => {
            const pile = piles.get(score) ?? [];
            return (
              <button
                type="button"
                key={score}
                data-score={score}
                className={"score-ruler-score" + (score === current ? " is-current" : "")}
                aria-label={`Ver ${score}`}
                aria-pressed={score === current}
                disabled={!pile.length && score !== own}
                onClick={() => {
                  setCurrent(score);
                  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                  center(score, still ? "instant" : "smooth");
                }}
              >
                <ScorePile score={score} pile={pile} />
                {score === own && (
                  <span className="score-ruler-game" aria-hidden="true">
                    <GameRowArtwork cover={game.cover} blankTitle={game.title} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p aria-live="polite">
        {same.length
          ? `${same.length} ${same.length === 1 ? "juego" : "juegos"} con ${current}`
          : `Ningún otro juego con ${current}`}
      </p>
      {same.length > 0 && (
        <ul>
          {same.map((other) => {
            const open = openerOf(other);
            return (
              <li key={other.title}>
                {open ? (
                  <button type="button" onClick={open}>
                    {other.title}
                  </button>
                ) : (
                  other.title
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
