"use client";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Heart } from "lucide-react";
import { z } from "zod";
import { apiRequest } from "@/lib/api-client";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { statuses, type Status } from "@/lib/types";
import {
  editedChanges,
  feedItemSchema,
  friendSchema,
  friendScoreSchema,
  personSchema,
  type FeedItem,
  type Friend,
  type FriendScore,
  type ReactionEmoji,
} from "./friends";
import { reviewedGames } from "@/features/library/similar-reviews";
import { ReviewsRuler } from "@/features/library/score-ruler";
import { PostReactions } from "./post-reactions";
import { kindOrder, reactionTarget, reactionsOf, withReaction } from "./reactions";
import { playedFirst, playedGames } from "./friend-scores";
import { journalPlaces, type JournalPlace } from "./journal-places";
import "./friends.css";

// A page left open across a release can meet post types it doesn't know yet:
// skip those posts instead of failing the whole timeline.
const feedPageSchema = z.object({
  items: z.array(z.unknown()).transform((rows) =>
    rows.flatMap((row) => {
      const item = feedItemSchema.safeParse(row);
      return item.success ? [item.data] : [];
    }),
  ),
  // Sent back as it came; only the API knows what is in it.
  nextBefore: z.string().nullable(),
});
export const friendsListSchema = z.object({
  friends: z.array(friendSchema),
  others: z.array(personSchema),
});

const noScores: FriendScore[] = [];
const friendScoresSchema = z.object({ scores: z.array(friendScoreSchema) });

type Filter = "all" | "review" | "session" | "started" | "finished";
const filters: [Filter, string][] = [
  ["all", "Todo"],
  ["review", "Reseñas"],
  ["session", "Sesiones"],
  ["started", "Empezados"],
  ["finished", "Terminados"],
];

const emptyFilterTitles: Record<Exclude<Filter, "all">, string> = {
  review: "No hay reseñas",
  session: "No hay sesiones",
  started: "No hay juegos empezados",
  finished: "No hay juegos terminados",
};

/** Whose posts the timeline shows. */
type Person = { id: string; name: string; mine: boolean };

function emptyTitle(filter: Filter, person: Person | undefined) {
  const what = filter === "all" ? "No hay novedades" : emptyFilterTitles[filter];
  if (!person) return what;
  if (person.mine) return what + (what.includes("juegos") ? " tuyos" : " tuyas");
  return `${what} de ${person.name}`;
}

const avatarColors = ["#3b82f6", "#16a34a", "#c026d3", "#ea580c", "#0891b2", "#dc2626", "#7c3aed", "#ca8a04"];
/** A steady colour per friend, so the same person always looks the same. */
export function friendColor(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return avatarColors[hash % avatarColors.length];
}

function initial(name: string) {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}

const dayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "long", day: "numeric", month: "short" });
const timeFormat = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit" });
const shortDay = new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" });

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Hoy", "Ayer" or a weekday with its date. */
export function feedDayLabel(at: string, now = new Date()) {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(at))) / 86_400_000);
  if (days === 0) return "Hoy";
  if (days === 1) return "Ayer";
  return dayFormat.format(new Date(at));
}

/** "hace 5 min", "hace 2 h" or the time of day for older posts. */
export function feedTimeLabel(at: string, now = new Date()) {
  const minutes = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "recién";
  if (minutes < 60) return `hace ${minutes} min`;
  if (minutes < 6 * 60 && startOfDay(now) === startOfDay(new Date(at))) return `hace ${Math.floor(minutes / 60)} h`;
  return timeFormat.format(new Date(at));
}

function sessionDay(playedOn: string) {
  const [year, month, day] = playedOn.split("-").map(Number);
  return shortDay.format(new Date(year, month - 1, day));
}

function hoursLabel(hours: number) {
  return hours.toLocaleString("es-AR", { maximumFractionDigits: 2 }) + " h";
}

function statusLabel(status: string | null) {
  return status ? (statuses[status as Status] ?? null) : null;
}

/** What someone is up to, taken from their newest post. */
export function friendActivity(items: FeedItem[], friendId: string) {
  const latest = items.find((item) => item.friendId === friendId);
  if (!latest) return "Sin actividad reciente";
  if (latest.kind === "finished")
    return (latest.status === "abandoned" ? "Dejó " : "Terminó ") + latest.title;
  if (latest.kind === "edit") return "Editó " + latest.title;
  if (latest.kind !== "review") return "Jugando " + latest.title;
  return (latest.status === "completed" ? "Terminó " : "Reseñó ") + latest.title;
}

function Cover({ url, title }: { url: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="friend-post-cover" aria-hidden="true">
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        <span className="friend-post-cover-blank">{title}</span>
      )}
    </span>
  );
}

function Avatar({ id, name }: { id: string; name: string }) {
  return (
    <span className="friend-avatar" style={{ background: friendColor(id) }} aria-hidden="true">
      {initial(name)}
    </span>
  );
}

const actions: Record<FeedItem["kind"], string> = {
  review: "reseñó",
  session: "anotó una sesión",
  started: "empezó a jugar",
  finished: "terminó",
  edit: "modificó",
};


function actionLabel(item: FeedItem) {
  return item.kind === "finished" && item.status === "abandoned" ? "lo dejó" : actions[item.kind];
}

/** One person's activity on one game in one day, shown as a single card. */
export type FeedGroup = {
  key: string;
  friendId: string;
  friend: string;
  mine: boolean;
  title: string;
  cover: string | null;
  at: string;
  items: FeedItem[];
};

function dayKey(at: string) {
  const date = new Date(at);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Groups posts (newest first) by person, game and local day. The feed has no
 * game id, so the game is its title, which is unique within one journal. */
export function groupFeed(items: FeedItem[]): FeedGroup[] {
  const groups = new Map<string, FeedGroup>();
  for (const item of items) {
    const key = [item.friendId, item.title, dayKey(item.at)].join("|");
    const group = groups.get(key);
    if (group) group.items.push(item);
    else
      groups.set(key, {
        key,
        friendId: item.friendId,
        friend: item.friend,
        mine: item.mine,
        title: item.title,
        cover: item.cover,
        at: item.at,
        items: [item],
      });
  }
  return [...groups.values()];
}

function joinActions(labels: string[]) {
  return labels.length < 2 ? (labels[0] ?? "") : labels.slice(0, -1).join(", ") + " y " + labels.at(-1);
}

function Score({ rating }: { rating: number }) {
  return (
    <span aria-label={`Puntuación: ${rating}/100`}>
      <b>{rating}</b>
      <small>/100</small>
    </span>
  );
}

/** The heart beside a friend's game: empty adds it to Deseos, filled is there. */
function WishHeart({
  title,
  place,
  online,
  onAddWish,
}: {
  title: string;
  place: JournalPlace | null;
  online: boolean;
  onAddWish: (title: string) => void;
}) {
  // A game that is in Biblioteca is no longer something to wish for.
  if (place === "library") return null;
  if (place) {
    const label = place === "wishlist" ? "En tu Lista de deseos" : "En tus Próximos";
    return (
      <span className="friend-post-wish" role="img" aria-label={label} title={label}>
        <Heart size={20} fill="currentColor" aria-hidden="true" />
      </span>
    );
  }
  return (
    <button
      type="button"
      className="friend-post-wish"
      aria-label={`Agregar ${title} a Deseos`}
      title="Agregar a Deseos"
      disabled={!online}
      onClick={() => onAddWish(title)}
    >
      <Heart size={20} aria-hidden="true" />
    </button>
  );
}

function FeedPost({
  group,
  now,
  similarReviews,
  reactions,
  children,
}: {
  group: FeedGroup;
  now: Date;
  /** What to show under a score. */
  similarReviews: (rating: number) => ReactNode;
  reactions: ReactNode;
  children?: ReactNode;
}) {
  const items = [...group.items].sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
  const of = <K extends FeedItem["kind"]>(kind: K) =>
    items.filter((item): item is Extract<FeedItem, { kind: K }> => item.kind === kind);
  const [started] = of("started");
  const [finished] = of("finished");
  const [review] = of("review");
  const sessions = of("session");
  // Newest first, so a field changed twice shows its latest value.
  const edited = of("edit")
    .flatMap((item) => editedChanges(item.fields, item.changes))
    .filter((change, index, all) => all.findIndex((other) => other.field === change.field) === index);
  const editedTexts = edited.filter((change) => change.long);
  const editedChips = edited.filter((change) => !change.long);
  const anyEdit = of("edit").length > 0;
  const status = statusLabel(items[0].status);
  const rating = review?.rating ?? (finished?.kind === "finished" ? finished.rating : null);
  const device = finished?.device ?? started?.device ?? null;
  const labels = [...new Set(items.map(actionLabel))];
  const kinds = [...new Set(items.map((item) => item.kind))];
  return (
    <li
      className={
        "friend-post " + kinds.map((kind) => "friend-post-" + kind).join(" ") + (group.mine ? " friend-post-mine" : "")
      }
    >
      <Cover url={group.cover} title={group.title} />
      <div className="friend-post-body">
        <p className="friend-post-meta">
          <Avatar id={group.friendId} name={group.friend} />
          <b>{group.friend}</b>
          {group.mine && <span className="friend-post-you">(vos)</span>}
          <span>{joinActions(labels)}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={group.at}>{feedTimeLabel(group.at, now)}</time>
        </p>
        <h3>{group.title}</h3>
        {(rating != null || started || finished || review) && (
          <p className="friend-post-score">
            {rating != null && <Score rating={rating} />}
            {finished ? (
              <span className="friend-chip">
                {finished.status === "abandoned" ? "✕" : "✓"} {status ?? "Terminado"}
              </span>
            ) : started ? (
              <span className="friend-chip">▶ {status ?? "Jugando"}</span>
            ) : (
              status && <span className="friend-chip">{status}</span>
            )}
            {device && <span className="friend-chip">{device}</span>}
          </p>
        )}
        {review?.reason && (
          <section className="friend-post-text">
            <h4>Por qué</h4>
            <p>{review.reason}</p>
          </section>
        )}
        {review?.comments && (
          <section className="friend-post-text">
            <h4>Comentarios adicionales</h4>
            <p>{review.comments}</p>
          </section>
        )}
        {sessions.map((session) => (
          <div key={session.id} className="friend-post-session">
            <p className="friend-post-score">
              <span className="friend-chip">{sessionDay(session.playedOn)}</span>
              {session.hours != null && <span className="friend-chip">{hoursLabel(session.hours)}</span>}
            </p>
            <p className="friend-post-note">{session.note}</p>
          </div>
        ))}
        {anyEdit && (editedChips.length > 0 || editedTexts.length === 0) && (
          <p className="friend-post-score" aria-label="Datos modificados">
            {(started || finished || review || sessions.length > 0) && <small className="friend-post-edited">Modificó</small>}
            {editedChips.length === 0 && <span className="friend-chip">Datos</span>}
            {editedChips.map((change) => (
              <span key={change.field} className="friend-chip">
                {change.value == null ? (
                  change.label
                ) : (
                  <>
                    <small className="friend-chip-label">{change.label}</small> {change.value}
                  </>
                )}
              </span>
            ))}
          </p>
        )}
        {editedTexts.map((change) => (
          <section key={change.field} className="friend-post-text">
            <h4>{change.label}</h4>
            <p>{change.value}</p>
          </section>
        ))}
        {rating != null && similarReviews(rating)}
        {reactions}
      </div>
      {children}
    </li>
  );
}

export function FriendsHeader() {
  return (
    <div className="page-heading">
      <div>
        <h1>
          Amigos<span className="accent">.</span>
        </h1>
      </div>
    </div>
  );
}

export function FriendsView({
  me,
  records,
  recordsReady,
  online,
  onAddWish,
  onOpenGame,
  onManage,
}: {
  me: { id: string; name: string } | null;
  records: JournalEntry[];
  /** Until the journal is known, no post says whether its game is in it. */
  recordsReady: boolean;
  online: boolean;
  onAddWish: (title: string) => void;
  onOpenGame: (entry: JournalEntry) => void;
  onManage: () => void;
}) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [scores, setScores] = useState<FriendScore[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [personId, setPersonId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [feed, list] = await Promise.all([
        apiRequest("/api/friends/feed", "GET", undefined, feedPageSchema, signal),
        apiRequest("/api/friends", "GET", undefined, friendsListSchema, signal),
      ]);
      setItems(feed.items);
      setNextBefore(feed.nextBefore);
      setFriends(list.friends);
      setNow(new Date());
      setState("ready");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setState("error");
    }
  }, []);

  useEffect(() => {
    if (!online) return;
    const controller = new AbortController();
    void load(controller.signal);
    // An extra: without it the posts only lose "Sus reseñas similares".
    apiRequest("/api/friends/scores", "GET", undefined, friendScoresSchema, controller.signal).then(
      (result) => setScores(result.scores),
      () => undefined,
    );
    return () => controller.abort();
  }, [load, online]);

  async function loadMore() {
    if (!nextBefore) return;
    setLoadingMore(true);
    try {
      const page = await apiRequest(
        "/api/friends/feed?before=" + encodeURIComponent(nextBefore),
        "GET",
        undefined,
        feedPageSchema,
      );
      setItems((current) => {
        const seen = new Set(current.map((item) => item.kind + item.id));
        return [...current, ...page.items.filter((item) => !seen.has(item.kind + item.id))];
      });
      setNextBefore(page.nextBefore);
    } catch {
      setState("error");
    } finally {
      setLoadingMore(false);
    }
  }

  /** Shows it at once, and puts it back when it could not be saved. */
  async function react(card: FeedItem[], emoji: ReactionEmoji) {
    const own = card.filter((item) => item.reactions.some((one) => one.mine && one.emoji === emoji));
    const active = own.length === 0;
    const targets = active ? [reactionTarget(card)] : own;
    const show = (on: boolean) =>
      setItems((current) =>
        current.map((item) =>
          targets.some(({ kind, id }) => kind === item.kind && id === item.id) ? withReaction(item, emoji, on) : item,
        ),
      );
    show(active);
    try {
      for (const { kind, id } of targets)
        await apiRequest("/api/friends/reactions", active ? "POST" : "DELETE", { kind, id, emoji });
    } catch (error) {
      show(!active);
      throw error;
    }
  }

  // A filter hides posts of a card, not the reactions the card got.
  const cards = useMemo(() => new Map(groupFeed(items).map((group) => [group.key, group.items])), [items]);
  const places = useMemo(() => journalPlaces(records), [records]);
  const played = useMemo(() => playedGames(records), [records]);
  const yourGames = useMemo(() => reviewedGames(records), [records]);
  const friendGames = useMemo(() => playedFirst(scores, played), [scores, played]);
  const people: Person[] = friends.map(({ id, name }) => ({ id, name, mine: false }));
  if (me) people.push({ id: me.id, name: me.name, mine: true });
  // Someone who is no longer in the list can't be unselected, so they don't filter.
  const person = people.find(({ id }) => id === personId);
  const shownId = person?.id;
  const shown = useMemo(
    () =>
      items.filter(
        (item) => (filter === "all" || item.kind === filter) && (!shownId || item.friendId === shownId),
      ),
    [filter, items, shownId],
  );
  const days = useMemo(() => {
    const days: { label: string; groups: FeedGroup[] }[] = [];
    for (const group of groupFeed(shown)) {
      const label = feedDayLabel(group.at, now);
      const day = days.at(-1);
      if (day?.label === label) day.groups.push(group);
      else days.push({ label, groups: [group] });
    }
    return days;
  }, [now, shown]);

  return (
    <div className="friends-layout">
      <div className="friends-feed">
        <div className="friends-filters" role="group" aria-label="Mostrar">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filter === value ? "active" : ""}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {state === "error" && (
          <div className="banner error" role="alert">
            No se pudo cargar la actividad de tus amigos.{" "}
            <button type="button" onClick={() => void load()}>
              Reintentar
            </button>
          </div>
        )}
        {state === "loading" && <p className="muted">Cargando…</p>}
        {state === "ready" && !shown.length && (
          <section className="panel friends-empty">
            <h2>
              {!items.length || (filter === "all" && !person)
                ? "Todavía no hay novedades"
                : emptyTitle(filter, person)}
            </h2>
            <p className="muted">
              {!items.length
                ? "Cuando tus amigos reseñen un juego o anoten una sesión, va a aparecer acá."
                : nextBefore
                  ? "No aparecen entre las novedades más recientes. Tocá Ver más para buscar en las anteriores."
                  : "Cuando haya, van a aparecer acá."}
            </p>
          </section>
        )}
        {days.map((day) => (
          <section key={day.label} aria-label={day.label}>
            <h2 className="friends-day">{day.label}</h2>
            <ul className="friend-posts">
              {day.groups.map((group) => (
                <FeedPost
                  key={group.key}
                  group={group}
                  now={now}
                  reactions={
                    <PostReactions
                      reactions={reactionsOf(cards.get(group.key) ?? group.items)}
                      canReact={!group.mine}
                      online={online}
                      onToggle={(emoji) => react(cards.get(group.key) ?? group.items, emoji)}
                    />
                  }
                  similarReviews={(rating) =>
                    group.mine ? (
                      <ReviewsRuler
                        games={yourGames}
                        game={{ title: group.title, rating, cover: group.cover ? { providerUrl: group.cover } : undefined }}
                        title="Tus reseñas similares"
                        openerOf={(game) => () => onOpenGame(game)}
                      />
                    ) : (
                      <ReviewsRuler
                        games={friendGames.get(group.friendId) ?? noScores}
                        game={{ title: group.title, rating, cover: group.cover ? { providerUrl: group.cover } : undefined }}
                        title="Sus reseñas similares"
                        openerOf={(game) => {
                          // Only a game you played has a page of yours to open.
                          const entry = played.of(game.title);
                          return entry && (() => onOpenGame(entry));
                        }}
                      />
                    )
                  }
                >
                  {!group.mine && recordsReady && (
                    <WishHeart
                      title={group.title}
                      place={places.of(group.title)}
                      online={online}
                      onAddWish={onAddWish}
                    />
                  )}
                </FeedPost>
              ))}
            </ul>
          </section>
        ))}
        {nextBefore && (
          <button type="button" className="secondary friends-more" disabled={loadingMore || !online} onClick={() => void loadMore()}>
            {loadingMore ? "Cargando…" : "Ver más"}
          </button>
        )}
      </div>
      <aside className="panel friends-side" aria-label="Tus amigos">
        <h2>Tus amigos · {friends.length}</h2>
        <ul>
          {people.map(({ id, name, mine }) => (
            <li key={id}>
              <button
                type="button"
                className="friends-side-person"
                aria-pressed={id === shownId}
                onClick={() => setPersonId(id === shownId ? null : id)}
              >
                <Avatar id={id} name={name} />
                <span>
                  {mine ? "Vos" : name}
                  <small>{friendActivity(items, id)}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {person && (
          <button type="button" className="text-button" onClick={() => setPersonId(null)}>
            Ver todos
          </button>
        )}
        <button type="button" className="text-button" onClick={onManage}>
          Elegir qué ve cada amigo
        </button>
      </aside>
    </div>
  );
}
