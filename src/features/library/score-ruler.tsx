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

/** Piles that can be gone through like cards: the front one slides to the back. */
function useShuffledPiles<Game extends ScoredGame>(piles: Map<number, Game[]>) {
  const [turns, setTurns] = useState<Record<number, number>>({});
  const [last, setLast] = useState<{ score: number; title: string } | null>(null);
  /** The games on a score, from the front to the back. */
  function pileOf(score: number) {
    const pile = piles.get(score) ?? [];
    const turn = pile.length ? (turns[score] ?? 0) % pile.length : 0;
    return [...pile.slice(turn), ...pile.slice(0, turn)];
  }
  function shuffle(score: number) {
    const pile = pileOf(score);
    if (pile.length < 2) return;
    setLast({ score, title: pile[0].title });
    setTurns((all) => ({ ...all, [score]: (all[score] ?? 0) + 1 }));
  }
  return {
    pileOf,
    shuffle,
    /** The game that has just gone to the back of this score. */
    sentBack: (score: number) => (last?.score === score ? last.title : undefined),
  };
}

const shuffleHint = "Tocá otra vez para pasar al siguiente juego";

/** The covers on a score, its mark on the ruler and its number. */
function ScorePile({
  score,
  pile,
  sentBack,
}: {
  score: number;
  /** From the front to the back. */
  pile: ScoredGame[];
  sentBack?: string;
}) {
  const cards = pile
    .map((game, depth) => ({ game, depth }))
    .filter(({ game, depth }) => depth < coversPerScore || game.title === sentBack)
    // A fixed order: moving a card in the page would cut its animation short.
    .sort((a, b) => a.game.title.localeCompare(b.game.title));
  return (
    <>
      <span className="score-ruler-pile">
        {cards.map(({ game, depth }) => (
          <span
            className={"score-ruler-cover" + (game.title === sentBack ? " is-sent-back" : "")}
            key={game.title}
            data-front={depth === 0 || undefined}
            style={
              {
                "--depth": Math.min(depth, coversPerScore - 1),
                "--layer": Math.max(coversPerScore - depth, 0),
              } as CSSProperties
            }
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
  const { pileOf, shuffle, sentBack } = useShuffledPiles(piles);
  if (rating === null || !piles.size) return null;
  const current = Math.round(rating);
  const same = pileOf(current);
  return (
    <div className="score-ruler" role="group" aria-label="Tus juegos con puntajes cercanos">
      <div className="score-ruler-window">
        <div className="score-ruler-track" style={{ "--score": rating } as CSSProperties}>
          {scores.map((score) => {
            const pile = pileOf(score);
            return (
              <button
                type="button"
                key={score}
                // The score is typed; the ruler is a shortcut for the pointer.
                tabIndex={-1}
                className={"score-ruler-score" + (score === current ? " is-current" : "")}
                style={{ "--at": score } as CSSProperties}
                aria-label={`Poner ${score}`}
                aria-description={score === current && pile.length > 1 ? shuffleHint : undefined}
                title={pile.map(({ title }) => title).join("\n") || undefined}
                disabled={disabled}
                // Keeps typing in the field.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (typedRating(value) === score) shuffle(score);
                  else onPick(String(score));
                }}
              >
                <ScorePile score={score} pile={pile} sentBack={sentBack(score)} />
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

/** Where to open a ruler over what is around its parent: below, or above without room. */
function useFloatingPlace(shown: boolean) {
  const root = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ above: false, shift: 0 });
  useLayoutEffect(() => {
    const box = root.current?.getBoundingClientRect();
    const anchor = root.current?.parentElement?.getBoundingClientRect();
    if (!box || !anchor) return;
    // The ruler has its full height only once there is a score to show.
    const height = 250;
    const [topBar, bottomBar] = [70, 80];
    setPlace({
      above:
        anchor.bottom + height + bottomBar > window.innerHeight &&
        anchor.top > height + topBar,
      shift: Math.min(0, window.innerWidth - 24 - anchor.left - box.width),
    });
  }, [shown]);
  return {
    ref: root,
    className: "score-ruler-floating" + (place.above ? " is-above" : ""),
    style: { marginLeft: place.shift },
  };
}

/** The ruler beside a score in a list, over the games around it. */
export function FloatingScoreRuler({
  records,
  ...props
}: Omit<RulerProps, "games"> & { records: JournalEntry[] }) {
  const games = useMemo(() => reviewedGames(records), [records]);
  const place = useFloatingPlace(typedRating(props.value) !== null);
  return (
    <div {...place}>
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

/** Opens a floating ruler to look around a review that already has its score. */
export function ReviewsRuler<Game extends ScoredGame>({
  title,
  games,
  ...props
}: ReviewsRulerProps<Game>) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const piles = useMemo(() => gamesByScore(games, props.game.title), [games, props.game.title]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  if (!piles.size) return null;
  return (
    <div
      className="reviews-ruler"
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        toggle.current?.focus({ preventScroll: true });
      }}
    >
      <button
        type="button"
        className="similar-reviews-toggle"
        ref={toggle}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {title}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && <BrowsingRuler {...props} id={id} piles={piles} label={title} />}
    </div>
  );
}

function BrowsingRuler<Game extends ScoredGame>({
  id,
  game,
  piles,
  label,
  openerOf,
}: Omit<ReviewsRulerProps<Game>, "title" | "games"> & {
  id: string;
  piles: Map<number, Game[]>;
  label: string;
}) {
  const place = useFloatingPlace(true);
  const view = useRef<HTMLDivElement>(null);
  const own = Math.round(game.rating);
  // The score in the middle, however the ruler got there.
  const [current, setCurrent] = useState(own);
  const shown = scoresAround([own, ...piles.keys()]);
  const [first] = shown;
  const { pileOf, shuffle, sentBack } = useShuffledPiles(piles);
  const same = pileOf(current);
  /** The first score is in the middle before scrolling, and the rest follow a step apart. */
  const step = () => view.current?.querySelector("button")?.offsetWidth ?? 1;
  function center(score: number, behavior: ScrollBehavior) {
    view.current?.scrollTo({ left: (score - first) * step(), behavior });
  }
  useLayoutEffect(() => {
    view.current?.scrollTo({ left: (own - first) * step(), behavior: "instant" });
  }, [own, first]);
  return (
    <div {...place} id={id}>
      <div className="score-ruler is-browsing" role="group" aria-label={label}>
        <div className="score-ruler-view">
          <div
            className="score-ruler-window"
            ref={view}
            onScroll={(event) => {
              const index = Math.round(event.currentTarget.scrollLeft / step());
              setCurrent(shown[Math.min(Math.max(index, 0), shown.length - 1)]);
            }}
          >
            <div className="score-ruler-scale">
              {shown.map((score) => {
                const pile = pileOf(score);
                return (
                  <button
                    type="button"
                    key={score}
                    tabIndex={pile.length ? 0 : -1}
                    className={"score-ruler-score" + (score === current ? " is-current" : "")}
                    aria-label={`Ver ${score}`}
                    aria-description={score === current && pile.length > 1 ? shuffleHint : undefined}
                    aria-pressed={score === current}
                    onClick={() => {
                      if (score === current) {
                        shuffle(score);
                        return;
                      }
                      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                      center(score, still ? "instant" : "smooth");
                    }}
                  >
                    <ScorePile score={score} pile={pile} sentBack={sentBack(score)} />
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
        </div>
        <p aria-live="polite">
          {same.length
            ? `${same.length} ${same.length === 1 ? "juego" : "juegos"} con ${current}: `
            : `Ningún otro juego con ${current}`}
          {same.map((other, index) => {
            const open = openerOf(other);
            return (
              <span key={other.title}>
                {index > 0 && ", "}
                {open ? (
                  <button type="button" onClick={open}>
                    {other.title}
                  </button>
                ) : (
                  <b>{other.title}</b>
                )}
              </span>
            );
          })}
        </p>
      </div>
    </div>
  );
}
