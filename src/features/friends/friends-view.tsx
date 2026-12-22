"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { apiRequest } from "@/lib/api-client";
import { statuses, type Status } from "@/lib/types";
import {
  editedFieldLabels,
  feedItemSchema,
  friendSchema,
  personSchema,
  type FeedItem,
  type Friend,
} from "./friends";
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
  nextBefore: z.string().nullable(),
});
export const friendsListSchema = z.object({
  friends: z.array(friendSchema),
  others: z.array(personSchema),
});

type Filter = "all" | "review" | "session" | "started" | "finished";
const filters: [Filter, string][] = [
  ["all", "Todo"],
  ["review", "Reseñas"],
  ["session", "Sesiones"],
  ["started", "Empezados"],
  ["finished", "Terminados"],
];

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

/** What a friend is up to, taken from their newest post. */
export function friendActivity(items: FeedItem[], friendId: string) {
  const latest = items.find((item) => item.friendId === friendId && !item.mine);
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

function editedFields(fields: string[]) {
  const labels = fields.flatMap((field) => (editedFieldLabels[field] ? [editedFieldLabels[field]] : []));
  return labels.length ? labels : ["Datos"];
}

function actionLabel(item: FeedItem) {
  return item.kind === "finished" && item.status === "abandoned" ? "lo dejó" : actions[item.kind];
}

function FeedPost({ item, now }: { item: FeedItem; now: Date }) {
  const status = statusLabel(item.status);
  return (
    <li className={"friend-post friend-post-" + item.kind + (item.mine ? " friend-post-mine" : "")}>
      <Cover url={item.cover} title={item.title} />
      <div className="friend-post-body">
        <p className="friend-post-meta">
          <Avatar id={item.friendId} name={item.friend} />
          <b>{item.friend}</b>
          {item.mine && <span className="friend-post-you">(vos)</span>}
          <span>{actionLabel(item)}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={item.at}>{feedTimeLabel(item.at, now)}</time>
        </p>
        <h3>{item.title}</h3>
        {item.kind === "review" ? (
          <>
            <p className="friend-post-score">
              {item.rating != null && (
                <span aria-label={`Puntuación: ${item.rating}/100`}>
                  <b>{item.rating}</b>
                  <small>/100</small>
                </span>
              )}
              {status && <span className="friend-chip">{status}</span>}
            </p>
            {item.reason && (
              <section className="friend-post-text">
                <h4>Por qué</h4>
                <p>{item.reason}</p>
              </section>
            )}
            {item.comments && (
              <section className="friend-post-text">
                <h4>Comentarios adicionales</h4>
                <p>{item.comments}</p>
              </section>
            )}
          </>
        ) : item.kind === "edit" ? (
          <p className="friend-post-score" aria-label="Datos modificados">
            {editedFields(item.fields).map((label) => (
              <span key={label} className="friend-chip">
                {label}
              </span>
            ))}
          </p>
        ) : item.kind === "finished" ? (
          <p className="friend-post-score">
            {item.rating != null && (
              <span aria-label={`Puntuación: ${item.rating}/100`}>
                <b>{item.rating}</b>
                <small>/100</small>
              </span>
            )}
            <span className="friend-chip">{item.status === "abandoned" ? "✕" : "✓"} {status ?? "Terminado"}</span>
            {item.device && <span className="friend-chip">{item.device}</span>}
          </p>
        ) : item.kind === "started" ? (
          <p className="friend-post-score">
            <span className="friend-chip">▶ {status ?? "Jugando"}</span>
            {item.device && <span className="friend-chip">{item.device}</span>}
          </p>
        ) : (
          <>
            <p className="friend-post-score">
              <span className="friend-chip">{sessionDay(item.playedOn)}</span>
              {item.hours != null && <span className="friend-chip">{hoursLabel(item.hours)}</span>}
            </p>
            <p className="friend-post-note">{item.note}</p>
          </>
        )}
      </div>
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
  online,
  onManage,
}: {
  online: boolean;
  onManage: () => void;
}) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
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

  const shown = useMemo(
    () => (filter === "all" ? items : items.filter((item) => item.kind === filter)),
    [filter, items],
  );
  const days = useMemo(() => {
    const groups: { label: string; items: FeedItem[] }[] = [];
    for (const item of shown) {
      const label = feedDayLabel(item.at, now);
      const group = groups.at(-1);
      if (group?.label === label) group.items.push(item);
      else groups.push({ label, items: [item] });
    }
    return groups;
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
            <h2>Todavía no hay novedades</h2>
            <p className="muted">
              Cuando tus amigos reseñen un juego o anoten una sesión, va a aparecer acá.
            </p>
          </section>
        )}
        {days.map((day) => (
          <section key={day.label} aria-label={day.label}>
            <h2 className="friends-day">{day.label}</h2>
            <ul className="friend-posts">
              {day.items.map((item) => (
                <FeedPost key={item.kind + item.id} item={item} now={now} />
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
          {friends.map((friend) => (
            <li key={friend.id}>
              <Avatar id={friend.id} name={friend.name} />
              <span>
                {friend.name}
                <small>{friendActivity(items, friend.id)}</small>
              </span>
            </li>
          ))}
        </ul>
        <button type="button" className="text-button" onClick={onManage}>
          Elegir qué ve cada amigo
        </button>
      </aside>
    </div>
  );
}
