"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Gamepad2, Search } from "lucide-react";
import { GlobalSearchDialog } from "./global-search-dialog";
import { searchJournal } from "./search";
import { searchTexts, writtenTexts } from "./text-search";
import { useAllSessions } from "./use-all-sessions";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { ResourceState } from "@/lib/resource";
import type { Offer } from "@/lib/types";

export type SearchDecision = "save" | "discard";
/** Where a match is: the game in its list, its page, or the page's Sesiones. */
export type SearchTarget = "list" | "page" | "sessions";
type Choice = { entry: JournalEntry; target: SearchTarget };
const textsShown = 10;

export function GlobalSearch({
  records,
  offers,
  state,
  online,
  blocked,
  dirty,
  saveError,
  canOpen,
  currentGame,
  onChoose,
  onAdd,
  onRetry,
}: {
  records: JournalEntry[];
  offers: Offer[];
  state: Pick<ResourceState<unknown>, "status" | "error" | "checkedAt">;
  online: boolean;
  blocked: boolean;
  dirty: boolean;
  saveError: string;
  canOpen: () => boolean;
  /** Set when the bar can show the current game in place of the search. */
  currentGame?: { showing: boolean; onToggle: () => void };
  onChoose: (
    entry: JournalEntry,
    target: SearchTarget,
    decision?: SearchDecision,
  ) => Promise<boolean>;
  onAdd: (title: string) => void;
  onRetry: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const [textLimit, setTextLimit] = useState(textsShown);
  const [pending, setPending] = useState<Choice | null>(null);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const groups = useMemo(
    () => searchJournal(records, query, offers),
    [records, query, offers],
  );
  const sessions = useAllSessions(open, online);
  const written = useMemo(
    () => (open ? writtenTexts(records, sessions.sessions) : []),
    [open, records, sessions.sessions],
  );
  const texts = useMemo(() => searchTexts(written, query), [written, query]);
  const total = groups.reduce((sum, group) => sum + group.entries.length, 0);
  let remaining = limit;
  const visible = groups.flatMap((group) => {
    const entries = group.entries.slice(0, Math.max(0, remaining));
    remaining -= entries.length;
    return entries.length ? [{ ...group, entries }] : [];
  });
  // The store search accepts 2 to 100 characters.
  const storeQuery = query.trim().slice(0, 100).trim();
  function show() {
    if (blocked || !canOpen()) return;
    setQuery("");
    setLimit(30);
    setTextLimit(textsShown);
    setPending(null);
    setFailed(false);
    setOpen(true);
  }
  function leave() {
    if (working) return;
    setOpen(false);
    setPending(null);
  }
  function close() {
    if (working) return;
    leave();
    (trigger.current ?? toggle.current)?.focus();
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      )
        return;
      if (
        document.querySelector('[role="dialog"]') ||
        (event.target instanceof Element &&
          event.target.closest(
            'input,textarea,select,[contenteditable]:not([contenteditable="false"])',
          ))
      )
        return;
      if (!blocked) {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function choose(choice: Choice, decision?: SearchDecision) {
    if (working || blocked) return;
    if (dirty && !decision) {
      setPending(choice);
      setFailed(false);
      return;
    }
    setWorking(true);
    setFailed(false);
    try {
      if (await onChoose(choice.entry, choice.target, decision)) {
        setOpen(false);
        setPending(null);
      } else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
    }
  }
  return (
    <>
      {!currentGame?.showing && (
        <button
          ref={trigger}
          type="button"
          className="global-search-trigger"
          aria-label="Buscar en todos mis juegos"
          aria-keyshortcuts="Control+K Meta+K"
          title="Buscar en todos mis juegos (Ctrl+K)"
          disabled={blocked}
          onClick={show}
        >
          <Search size={17} />
          <span>Buscar en todos mis juegos</span>
          <kbd>Ctrl K</kbd>
        </button>
      )}
      {currentGame && (
        <button
          ref={toggle}
          type="button"
          className="global-search-toggle"
          aria-label={
            currentGame.showing
              ? "Mostrar la búsqueda"
              : "Mostrar el juego en curso"
          }
          title={
            currentGame.showing
              ? "Mostrar la búsqueda"
              : "Mostrar el juego en curso"
          }
          onClick={currentGame.onToggle}
        >
          {currentGame.showing ? (
            <Search size={17} aria-hidden="true" />
          ) : (
            <Gamepad2 size={17} aria-hidden="true" />
          )}
        </button>
      )}
      {open && (
        <GlobalSearchDialog
          query={query}
          working={working}
          online={online}
          state={state}
          onClose={close}
          onLeave={leave}
          onQueryChange={(value) => {
            setQuery(value);
            setLimit(30);
            setTextLimit(textsShown);
            setPending(null);
            setFailed(false);
          }}
          onRetry={onRetry}
          decision={
            pending
              ? {
                  title: pending.entry.title,
                  failed,
                  saveError,
                  blocked,
                  onSave: () => void choose(pending, "save"),
                  onDiscard: () => void choose(pending, "discard"),
                  onKeepEditing: close,
                }
              : undefined
          }
          results={{
            failed,
            groupCount: groups.length,
            total,
            visible,
            moreCount: total - limit,
            disabled: working || blocked,
            onChoose: (entry, target) => void choose({ entry, target }),
            query,
            texts: texts.slice(0, textLimit),
            textCount: texts.length,
            sessionsState: sessions.state,
            onRetrySessions: () => void sessions.load(),
            onShowMoreTexts: () => setTextLimit((value) => value + 30),
            storeQuery,
            online,
            onAdd: () => {
              close();
              onAdd(storeQuery);
            },
            onShowMore: () => setLimit((value) => value + 30),
          }}
        />
      )}
    </>
  );
}
