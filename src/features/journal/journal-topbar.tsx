import { useLayoutEffect, useState, type ComponentProps, type ReactNode } from "react";
import { Bell, PenLine, SlidersHorizontal } from "lucide-react";
import { GameThemeArtwork } from "@/features/library/game-theme-dialog";
import { GlobalSearch } from "@/features/search/global-search";
import { QuickSession } from "@/features/sessions/quick-session";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { unsavedWork } from "@/lib/unsaved-work";

const searchKey = "journal-topbar-search";

/** Whether the bar shows the search in place of the current game, on this device. */
function useSearchInBar() {
  const [showing, setShowing] = useState(false);
  useLayoutEffect(() => {
    try {
      setShowing(localStorage.getItem(searchKey) === "1");
    } catch {}
  }, []);
  function toggle() {
    setShowing(!showing);
    try {
      localStorage.setItem(searchKey, showing ? "0" : "1");
    } catch {}
  }
  return { showing, toggle };
}

/** The bar at the top: the current game or the search, Cuaderno and notifications. */
export function JournalTopbar({
  menuButton,
  currentGame,
  hasCurrentGame,
  onOpenCurrentGame,
  onPersonalizeCurrentGame,
  online,
  onSessionAdded,
  search,
  notebook,
  unreadCount,
  onOpenNotifications,
  memberName,
}: {
  menuButton: ReactNode;
  currentGame: JournalEntry | undefined;
  /** Already known before the game itself arrives. */
  hasCurrentGame: boolean;
  onOpenCurrentGame: () => void;
  onPersonalizeCurrentGame: (trigger: HTMLButtonElement) => void;
  online: boolean;
  onSessionAdded: (gameTitle: string) => void;
  search: Omit<ComponentProps<typeof GlobalSearch>, "currentGame">;
  notebook: ReactNode;
  unreadCount: number | null;
  onOpenNotifications: () => void;
  memberName: string | undefined;
}) {
  const searchInBar = useSearchInBar();
  // Kept here, not beside its button, so the search can take the game's place
  // without losing what was typed. The game is the one of the click.
  const [session, setSession] = useState<{
    entryId: string;
    gameTitle: string;
    trigger: HTMLElement;
    anchor: { top: number; left: number };
  } | null>(null);
  function toggleSession(trigger: HTMLElement, game: JournalEntry) {
    // With something typed, the form stays: only it can discard the text.
    if (session) return unsavedWork.has("quickSession") ? undefined : setSession(null);
    if (!game.id) return;
    const bar = (trigger.parentElement ?? trigger).getBoundingClientRect();
    setSession({
      entryId: game.id,
      gameTitle: game.title,
      trigger,
      anchor: { top: bar.bottom + 10, left: bar.left },
    });
  }
  return (
    <header className="topbar">
      {menuButton}
      {currentGame && !searchInBar.showing && (
        <div className="now-playing">
          <button type="button" className="now-playing-open" onClick={onOpenCurrentGame}>
            <span aria-hidden="true"><GameThemeArtwork entry={currentGame} /></span>
            <span className="now-playing-copy">
              <span>Jugando ahora</span>
              <strong>{currentGame.title}</strong>
            </span>
          </button>
          {currentGame.id && (
            <button
              type="button"
              className="now-playing-session"
              aria-label={`Anotar sesión de ${currentGame.title}`}
              aria-haspopup="dialog"
              aria-expanded={!!session}
              title="Anotar sesión"
              onClick={(event) => toggleSession(event.currentTarget, currentGame)}
            >
              <PenLine size={18} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="now-playing-settings"
            aria-label="Personalizar Jugando ahora"
            aria-haspopup="dialog"
            title="Personalizar Jugando ahora"
            onClick={(event) => onPersonalizeCurrentGame(event.currentTarget)}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
          </button>
        </div>
      )}
      <GlobalSearch
        {...search}
        currentGame={
          hasCurrentGame
            ? { showing: !searchInBar.showing, onToggle: searchInBar.toggle }
            : undefined
        }
      />
      <span className="topbar-right">
        {notebook}
        <button
          className="notification-count"
          aria-label="Ver notificaciones"
          onClick={onOpenNotifications}
        >
          <Bell size={16} />
          {unreadCount ?? "?"}
        </button>
        <span className="avatar">
          {(memberName ?? "G").slice(0, 1).toUpperCase()}
        </span>
      </span>
      {session && (
        <QuickSession
          key={session.entryId}
          {...session}
          online={online}
          onClose={() => setSession(null)}
          onAdded={() => {
            setSession(null);
            onSessionAdded(session.gameTitle);
          }}
        />
      )}
    </header>
  );
}
