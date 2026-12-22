"use client";
import { SettingsScreen, SettingsScreenHeader } from "@/features/settings/settings-screen";
import { useJournalPalette } from "@/features/settings/use-journal-palette";
import { useMemberAppearance, type MemberAppearance } from "@/features/settings/use-member-appearance";
import {
  SuggestionsPanel,
  SuggestionsPanelHeader,
} from "@/features/suggestions/suggestions-panel";
import { FriendsHeader, FriendsView } from "@/features/friends/friends-view";
import { QuickEditor } from "./mobile/quick-editor";
import { GlobalSearch } from "@/features/search/global-search";
import { entryDestination } from "@/lib/journal/entry-destination";
import { useInlineEditing } from "./use-inline-editing";
import { InlineEditBar } from "./inline/inline-edit-bar";
import type { OfferTargetUpdate } from "@/features/stores/target-draft";
import type { StoreSearchResult } from "@/features/stores/store-search";
import { useNotificationNavigation } from "@/features/notifications/use-notification-navigation";
import { ApiRequestError } from "@/lib/api-client";
import { findDuplicates } from "@/lib/journal/duplicates";
import { DuplicateWarning } from "@/features/entries/duplicate-warning";
import { recordSchema } from "@/lib/validation";
import { recordsResponseSchema } from "@/lib/contracts";
import { apiRequest } from "@/lib/api-client";
import { importBatchSchema } from "@/features/imports/contracts";
import { pickSpreadsheet } from "@/features/imports/google";
import type {
  JournalLocation,
  JournalView,
} from "@/lib/journal/journal-location";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { disablePush } from "@/features/notifications/push-client";
import { releaseHasArrived } from "@/lib/releases";
import { UpcomingScreen, UpcomingScreenHeader } from "@/features/upcoming/upcoming-screen";
import { browserClient } from "@/lib/supabase/client";
import { emptyRecord } from "@/lib/types";
import { useJournalCollection } from "./use-journal-collection";
import { useJournalData, type InitialJournal } from "./use-journal-data";
import { useJournalLocation } from "./use-journal-location";
import { hasActiveDiscount } from "@/features/wishlist/wishlist-display";
import { WishlistScreen, WishlistScreenHeader } from "@/features/wishlist/wishlist-screen";
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Compass,
  ChartNoAxesCombined,
  Bell,
  Heart,
  Library,
  LogOut,
  Menu,
  Settings,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { saveResponseSchema } from "@/lib/contracts";
import { DriveBackupPanel } from "@/features/settings/drive-backup-panel";
import { BackupStatus } from "@/features/settings/backup-status";
import { EntryEditor } from "@/features/entries/entry-editor";
import {
  ImportReviewDialog,
  type ImportBatch,
  type ImportResolutions,
} from "@/features/imports/import-review-dialog";
import { useJournalColumns } from "./journal-columns";
import {
  JournalCollectionSummary,
} from "./journal-collection-panel";
import { JournalToolbar } from "./journal-toolbar";
import { HistoryScreen, HistoryScreenHeader } from "@/features/library/history/history-screen";
import { LibraryScreen, LibraryScreenHeader } from "@/features/library/library-screen";
import { LibrarySectionNav, WishSectionNav } from "@/features/library/library-section-nav";
import { useGameTheme } from "@/features/library/use-game-theme";
import {
  GameThemeArtwork,
  GameThemeDialog,
  gameThemeStyle,
} from "@/features/library/game-theme-dialog";
import { Notebook } from "@/features/notebook/notebook-panel";
import { NotificationDrawer } from "@/features/notifications/notification-drawer";
import {
  StatisticsPanel,
  StatisticsPanelHeader,
} from "@/features/statistics/statistics-panel";
import { SeriesManager } from "@/features/library/series/series-manager";
import { CoverGlow } from "@/features/entries/game-cover";
import { effectiveCoverUrl } from "@/lib/covers";
import "@/features/library/notebook-library.css";
import "./notebook-theme.css";
import "@/features/library/cover-cards.css";
import "@/features/library/game-page.css";
import "@/features/sessions/play-sessions.css";

const nav = [
  ["library", "Biblioteca", Library],
  ["wishlist", "Lista de deseos", Heart],
  ["friends", "Amigos", Users],
  ["suggestions", "¿Qué juego ahora?", Compass],
  ["statistics", "Estadísticas", ChartNoAxesCombined],
  ["settings", "Configuración", Settings],
] as const;
const topbarSearchKey = "journal-topbar-search";
export function JournalApp({
  initialLocation,
  initialAppearance,
  initialJournal,
}: {
  initialLocation?: JournalLocation;
  initialAppearance?: MemberAppearance | null;
  initialJournal?: InitialJournal | null;
} = {}) {
  const detailNavigationGuard = useRef<() => boolean>(() => true);
  const canRestoreLocation = useCallback(() => detailNavigationGuard.current(), []);
  const journalLocation = useJournalLocation(initialLocation, canRestoreLocation);
  const {
    view,
    query,
    status,
    discount,
    access,
    review,
    platform,
    year: selectedYear,
    sort,
    setView,
    setSort,
  } = journalLocation;
  const librarySection = journalLocation.librarySection;
  const {
    records,
    offers,
    loading,
    online,
    warnings,
    resourceStates,
    error,
    notice,
    busy,
    member,
    notifications,
    unreadCount,
    notificationsCheckedAt,
    notificationPageCheckedAt,
    notificationReadsPending,
    waitForNotificationReads,
    observeNotificationReads,
    readNotifications,
    setBusy,
    setError,
    setNotice,
    refreshJournal,
    performAction,
    removeRecord,
    acceptRecord,
    refreshRecords,
    getRecord,
  } = useJournalData(initialJournal);
  const { preferences, saveAppearance } = useMemberAppearance(
    member?.id, setNotice, initialAppearance,
  );
  const { gameTheme, setGameTheme, selectGameTheme } = useGameTheme(
    member?.id, records, preferences.game, (game, expectedGame) => saveAppearance({ game }, expectedGame),
  );
  // The pinned game's record arrives after the first paint; its color is already known.
  const gameColor = gameTheme?.color ?? (loading ? preferences.game?.color : undefined);
  const [topbarSearch, setTopbarSearch] = useState(false);
  useLayoutEffect(() => {
    try {
      setTopbarSearch(localStorage.getItem(topbarSearchKey) === "1");
    } catch {}
  }, []);
  function toggleTopbarSearch() {
    setTopbarSearch(!topbarSearch);
    try {
      localStorage.setItem(topbarSearchKey, topbarSearch ? "0" : "1");
    } catch {}
  }
  useJournalPalette(preferences.palette);
  const [themeDraft, setThemeDraft] = useState<{ memberId: string; entryId: string } | null>(null);
  const themeTrigger = useRef<HTMLButtonElement | null>(null);
  const themeEntry = themeDraft && themeDraft.memberId === member?.id
    ? getRecord(themeDraft.entryId)
    : undefined;
  const themeEntryId = themeEntry?.id;
  const appliedThemeColor = gameTheme && gameTheme.entry.id === themeEntryId
    ? gameTheme.color
    : undefined;
  function openGameTheme(entry: JournalEntry, trigger: HTMLButtonElement) {
    if (!member?.id || !entry.id) return;
    themeTrigger.current = trigger;
    setThemeDraft({ memberId: member.id, entryId: entry.id });
  }
  const inlineEditing = useInlineEditing({
    records,
    online,
    blocked: busy,
    acceptRecord,
  });
  const openNotification = useNotificationNavigation({
    location: journalLocation,
    records,
    offers,
    recordsReady: resourceStates.records.checkedAt !== null,
    online,
    readNotifications,
    setNotice,
    setError,
  });
  const [releaseNow, setReleaseNow] = useState(() => new Date());
  const detailEntryId = journalLocation.detailEntry;
  const detailEntry = view === "library" && detailEntryId ? getRecord(detailEntryId) : undefined;
  const setDetailEntryId = journalLocation.setDetailEntry;
  // A game opens from its top, and closing it returns to the same place in the list.
  const listPosition = useRef<number | null>(null);
  const returnToList = useRef(false);
  useLayoutEffect(() => {
    if (detailEntryId) {
      document
        .querySelector(".library-notebook-spread")
        ?.scrollIntoView({ block: "start", behavior: "instant" });
      returnToList.current = false;
      return;
    }
    if (returnToList.current && listPosition.current !== null)
      window.scrollTo({ top: listPosition.current, behavior: "instant" });
    returnToList.current = false;
    listPosition.current = null;
  }, [detailEntryId]);
  const [detailDraftDirty, setDetailDraftDirtyState] = useState(false);
  // State set from the editor's effect renders a task later. The guard reads the
  // ref so that going back in that gap cannot drop the edit.
  const detailDraftDirtyNow = useRef(false);
  const setDetailDraftDirty = useCallback((dirty: boolean) => {
    detailDraftDirtyNow.current = dirty;
    setDetailDraftDirtyState(dirty);
  }, []);
  // A play session typed in the open game and not saved yet.
  const detailSessionDraft = useRef(false);
  const setDetailSessionDraft = useCallback((pending: boolean) => {
    detailSessionDraft.current = pending;
  }, []);
  const [recapOpen, setRecapOpen] = useState(false);
  const closeRecap = useCallback(() => setRecapOpen(false), []);
  const [detailEditorRevision, setDetailEditorRevision] = useState(0);
  const detailBackRequest = useRef<(() => void) | null>(null);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const refreshInFlight = useRef(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  // A store page chosen before the editor opened, such as from the notebook.
  const [editingStorePage, setEditingStorePage] =
    useState<StoreSearchResult>();
  const [editingDraft, setEditingDraft] = useState<JournalEntry | undefined>(
    undefined,
  );
  const [quickEntry, setQuickEntry] = useState<JournalEntry | null>(null);
  const restoreNotebookEditorFocus = useRef(false);
  const [undoEntry, setUndoEntry] = useState<{
    id: string;
    expires: number;
  } | null>(null);
  useEffect(() => {
    if (!undoEntry) return;
    const timeout = setTimeout(
      () => setUndoEntry(null),
      Math.max(0, undoEntry.expires - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [undoEntry]);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(timeout);
  }, [notice, setNotice]);
  const openEntry = useCallback(
    (entry: JournalEntry, storePage?: StoreSearchResult) => {
      if (!detailNavigationGuard.current()) return;
      setDetailEntryId("");
      setDetailDraftDirty(false);
      restoreNotebookEditorFocus.current = false;
      setEditingDraft(undefined);
      setEditingStorePage(storePage);
      setEditingEntry(entry);
    },
    [setDetailDraftDirty, setDetailEntryId],
  );
  function addEntry() {
    openEntry({ ...emptyRecord, status: "wishlist" });
  }
  /** Opens the store search with a title that was typed elsewhere. */
  function addEntryTitled(title: string) {
    openEntry({ ...emptyRecord, status: "wishlist", title });
  }
  /** Opens the quick add form with a store page found for a noted game. */
  function addEntryFromStore(title: string, storePage: StoreSearchResult) {
    openEntry({ ...emptyRecord, status: "wishlist", title }, storePage);
  }
  function openLibraryListEntry(entry: JournalEntry, navigate = false) {
    if (inlineEditing.dirty || inlineEditing.saving || busy || savingEntry) {
      setNotice("Guardá o cancelá la edición actual antes de abrir otra.");
      return false;
    }
    const current = getRecord(entry.id ?? "");
    if (!current) {
      setNotice("La partida ya no está disponible.");
      return false;
    }
    inlineEditing.cancel();
    if (navigate && (view !== "library" || librarySection !== "games")) {
      journalLocation.setLibrarySection("games");
    }
    const id = current.id ?? current.sourceKey;
    if (!detailEntryId)
      listPosition.current =
        view === "library" && librarySection === "games" ? window.scrollY : null;
    setDetailEntryId(id);
    setDetailDraftDirty(false);
    setEditingDraft(undefined);
    setEditingEntry(null);
    return true;
  }
  function openNowPlaying() {
    if (!gameTheme || !detailNavigationGuard.current()) return;
    if (gameTheme.entry.id !== detailEntryId && !openLibraryListEntry(gameTheme.entry, true)) return;
    setSidebarOpen(false);
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(".library-notebook-back")?.focus();
    });
  }
  function closeLibraryDetail() {
    const returnId = detailEntryId;
    const keepsPosition = listPosition.current !== null;
    returnToList.current = true;
    setDetailEntryId("");
    setDetailDraftDirty(false);
    requestAnimationFrame(() => {
      const row = Array.from(document.querySelectorAll<HTMLElement>("[data-entry-id]"))
        .find((node) => node.dataset.entryId === returnId && node.getClientRects().length > 0);
      const button = row?.querySelector<HTMLButtonElement>(".inline-details, [data-quick-edit-id]");
      const target = button ?? row;
      if (target) {
        target.focus({ preventScroll: true });
        // An edit can move the game elsewhere in the list.
        const { top, bottom } = target.getBoundingClientRect();
        if (!keepsPosition || top < 0 || bottom > window.innerHeight)
          target.scrollIntoView({ block: "center", behavior: "instant" });
      } else {
        const heading = document.querySelector<HTMLElement>(".notebook-library-heading h1");
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      }
    });
  }
  async function signOut() {
    if (detailDraftDirty || inlineEditing.dirty || inlineEditing.saving) {
      setNotice("Guardá o cancelá la edición antes de cerrar sesión.");
      return;
    }
    if (detailSessionDraft.current) {
      setNotice("Guardá o borrá la sesión de juego que escribiste antes de salir de tu cuenta.");
      return;
    }
    try {
      await disablePush().catch(() => {});
      const result = await browserClient().auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      location.assign("/login");
    } catch {
      setError("No se pudo cerrar sesión. Conectate y volvé a intentarlo.");
    }
  }
  const [duplicate, setDuplicate] = useState<{
    candidate: JournalEntry;
    matches: JournalEntry[];
    offerTargets: OfferTargetUpdate[];
  } | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  useEffect(() => {
    if (detailEntryId && !detailEntry && !loading && resourceStates.records.checkedAt && !resourceStates.records.error) {
      setDetailEntryId("");
      setDetailDraftDirty(false);
      returnToList.current = true;
      setNotice("La partida ya no está disponible.");
    }
  }, [detailEntryId, detailEntry, loading, resourceStates.records.checkedAt, resourceStates.records.error, setDetailDraftDirty, setDetailEntryId, setNotice]);
  detailNavigationGuard.current = () => {
    if (detailEntryId && (detailDraftDirtyNow.current || inlineEditing.dirty || inlineEditing.saving || savingEntry)) {
      setNotice("Guardá o cancelá la edición antes de salir de la ficha.");
      return false;
    }
    if (detailEntryId && detailSessionDraft.current) {
      setNotice("Guardá o borrá la sesión que escribiste antes de salir de la ficha.");
      return false;
    }
    return true;
  };
  async function saveNotebookReminder(id: string, reminder: string, previous: string) {
    const entry = getRecord(id);
    if (!entry?.updated_at || entry.status !== "playing")
      throw Error("Esta partida ya no está en curso.");
    if (!navigator.onLine)
      throw Error("Necesitás conexión para guardar.");
    if (
      busy ||
      savingEntry ||
      inlineEditing.saving ||
      (detailDraftDirty && detailEntryId === id) ||
      (inlineEditing.dirty && inlineEditing.active?.entry.id === id)
    )
      throw Error(
        "Guardá o cancelá la edición actual antes de guardar el recordatorio.",
      );
    if ((entry.reminder ?? "") !== previous)
      throw Error("El recordatorio cambió. Elegí cuál conservar.");

    const candidate = recordSchema.safeParse({ ...entry, reminder });
    if (!candidate.success) {
      if (candidate.error.issues.some((issue) => issue.path[0] === "reminder"))
        throw Error(
          "El recordatorio admite hasta 5.000 caracteres. Acortá el texto.",
        );
      throw Error("No se pudo guardar el recordatorio de esta partida.");
    }
    try {
      const { record } = await apiRequest(
        "/api/records",
        "POST",
        candidate.data,
        saveResponseSchema,
      );
      if (record?.id !== id || !record.updated_at || record.reminder !== reminder)
        throw new ApiRequestError(
          "No se pudo confirmar el recordatorio. Volvé a intentarlo.",
          200,
          "INVALID_RESPONSE",
        );
      acceptRecord(record);
    } catch (failure) {
      if (failure instanceof ApiRequestError) {
        if (["CONFLICT", "NETWORK", "INVALID_RESPONSE"].includes(failure.code)) {
          await refreshRecords();
          if (getRecord(id)?.reminder === reminder) return;
        }
        if (failure.code === "CONFLICT")
          throw Error(
            "La partida cambió. Revisá el recordatorio y volvé a intentarlo.",
            { cause: failure },
          );
      }
      throw failure;
    }
  }
  const saveInFlight = useRef(false);
  async function saveEntry(
    candidate: JournalEntry,
    allowDuplicate = false,
    offerTargets: OfferTargetUpdate[] = [],
  ) {
    if (saveInFlight.current) return false;
    if (!navigator.onLine) {
      setError("Necesitás conexión para guardar.");
      return false;
    }
    const matches = !candidate.gameId
      ? findDuplicates(candidate, records, offers)
      : [];
    if (matches.length && !allowDuplicate) {
      setDuplicate({ candidate, matches, offerTargets });
      return false;
    }
    saveInFlight.current = true;
    setSavingEntry(true);
    try {
      const saved = await performAction(async () => {
        try {
          const recordData = recordSchema.parse(candidate);
          for (const target of offerTargets)
            await apiRequest("/api/offers", "PATCH", target);
          return await apiRequest(
            "/api/records",
            "POST",
            { ...recordData, allowDuplicate },
            saveResponseSchema,
          );
        } catch (failure) {
          if (
            failure instanceof ApiRequestError &&
            failure.code === "DUPLICATE"
          ) {
            const result = recordsResponseSchema.shape.records.safeParse(
              (failure.details as { matches?: unknown })?.matches,
            );
            if (result.success)
              setDuplicate({ candidate, matches: result.data, offerTargets });
          }
          throw failure;
        }
      }, "Entrada guardada.");
      if (saved) {
        restoreNotebookEditorFocus.current = false;
        if (!detailEntryId) setEditingEntry(null);
        else {
          setDetailDraftDirty(false);
          setDetailEditorRevision((revision) => revision + 1);
        }
        setDuplicate(null);
      }
      return saved;
    } finally {
      saveInFlight.current = false;
      setSavingEntry(false);
    }
  }
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [resolutions, setResolutions] = useState<ImportResolutions>({});
  useEffect(() => {
    if (view !== "upcoming" && view !== "suggestions") return;
    const update = () => setReleaseNow(new Date());
    update();
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [view]);
  const { games, summary, platforms, yearOptions } = useJournalCollection({
    records,
    offers,
    view,
    query,
    status,
    discount,
    access,
    review,
    platform,
    scale: journalLocation.scale,
    selectedYear,
  });
  function entryRowClass(record: JournalEntry): string | undefined {
    if (view === "library" && record.status === "playing")
      return "library-playing";
    if (view === "upcoming" && releaseHasArrived(record, releaseNow))
      return "upcoming-released";
    if (
      view === "wishlist" &&
      hasActiveDiscount(
        offers.filter((offer) => offer.game_id === record.gameId),
      )
    )
      return "wishlist-discounted";
    return undefined;
  }
  // Preserve table cell component identities while calling the current navigation guards.
  const openColumnEntryRef = useRef<(entry: JournalEntry) => void>(() => {});
  openColumnEntryRef.current = (entry) => {
    if (view === "library") openLibraryListEntry(entry);
    else openEntry(entry);
  };
  const openColumnEntry = useCallback(
    (entry: JournalEntry) => openColumnEntryRef.current(entry),
    [],
  );
  const columns = useJournalColumns({
    view,
    offers,
    sort,
    releaseNow,
    refreshing: refreshingPrices,
    onEdit: openColumnEntry,
  });
  const table = useReactTable({
    data: games,
    getRowId: (entry) => entry.id ?? entry.sourceKey,
    columns,
    state: {
      sorting: sort,
      columnVisibility:
        view === "library"
          ? {
              status: false,
              finished: false,
              hours: false,
              rating: false,
              notes: false,
            }
          : view === "journal"
            ? { notes: false }
            : {},
    },
    onSortingChange: setSort,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  async function importSheet() {
    setBusy(true);
    try {
      const selection = await pickSpreadsheet();
      const result = await apiRequest(
        "/api/import",
        "POST",
        selection,
        importBatchSchema,
      );
      setBatch(result);
      setResolutions({});
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function switchView(v: JournalView) {
    if (!detailNavigationGuard.current()) return;
    if (v === "library") journalLocation.setLibrarySection("games");
    else setView(v);
    window.scrollTo(0, 0);
    setSidebarOpen(false);
  }
  const seriesActive = view === "library" && librarySection === "series";
  const collection = {
    loading,
    resultsCount: games.length,
    hasRecords: records.length > 0,
    recordsError: !!resourceStates.records.error,
    inlineEditing:
      detailEntryId && detailDraftDirty
        ? { ...inlineEditing, canEdit: false }
        : inlineEditing,
    tableProps: {
      table,
      offers,
      releaseNow,
      refreshing: refreshingPrices,
      entryRowClass,
      focusedEntry: journalLocation.focusedEntry,
      onQuickEdit: (entry: JournalEntry) => {
        if (inlineEditing.dirty || inlineEditing.saving || busy || savingEntry) {
          setNotice(
            "Guardá o cancelá la edición actual antes de abrir otra.",
          );
          return;
        }
        inlineEditing.cancel();
        if (view === "library") {
          openLibraryListEntry(entry);
          return;
        }
        setQuickEntry({ ...entry });
      },
    },
  };
  const glowEntries = detailEntry
    ? [detailEntry]
    : view === "statistics"
      ? records
      : table.getRowModel().rows.map(({ original }) => original);
  const withCover = glowEntries.filter(({ cover }) => effectiveCoverUrl(cover));
  /** The cover that colours the page: the game being played, or the first one listed. */
  const glowCover = (
    withCover.find(({ status }) => status === "playing") ?? withCover[0]
  )?.cover;
  /** Something is open or saving that a search or a new game would replace. */
  const dialogsBlocked =
    busy ||
    savingEntry ||
    inlineEditing.saving ||
    !!editingEntry ||
    !!quickEntry ||
    !!batch ||
    !!duplicate ||
    journalLocation.notificationOpen;
  return (
    <div
      className={
        "app-shell notebook-app" +
        (["library", "journal"].includes(view) ? " notebook-library" : "") +
        (gameColor ? " has-game-theme" : "")
      }
      style={gameColor ? gameThemeStyle(gameColor) : undefined}
    >
      <aside
        id="journal-full-navigation"
        className={"sidebar " + (sidebarOpen ? "open" : "")}
      >
        <a href="/" className="brand">
          <span className="brand-icon">gj.</span>
          <span>Game Journal</span>
        </a>
        <button
          type="button"
          className="notebook-menu-close"
          aria-label="Cerrar menú"
          onClick={() => setSidebarOpen(false)}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <nav aria-label="Navegación principal">
          {nav.map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => switchView(key)}
              className={
                (key === "library" && ["library", "journal"].includes(view)) ||
                (key === "wishlist" && view === "upcoming") ||
                view === key
                  ? "active"
                  : ""
              }
              aria-current={
                (key === "library" && ["library", "journal"].includes(view)) ||
                (key === "wishlist" && view === "upcoming") ||
                view === key
                  ? "page"
                  : undefined
              }
            >
              <Icon size={18} />
              {label}
              {key === "wishlist" && (
                <span className="nav-count" title="Juegos en descuento">
                  {
                    records.filter(
                      (record) =>
                        record.status === "wishlist" &&
                        !!record.gameId &&
                        hasActiveDiscount(
                          offers.filter(
                            (offer) => offer.game_id === record.gameId,
                          ),
                        ),
                    ).length
                  }
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>{member?.display_name ?? "Game Journal"}</p>
          <button
            className="text-button"
            onClick={async () => {
              await signOut();
            }}
          >
            <LogOut size={15} />
            Cerrar sesión
          </button>
        </div>
      </aside>
      {sidebarOpen && (
        <button
          type="button"
          className="notebook-menu-scrim"
          aria-label="Cerrar menú"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <nav className="notebook-bottom-nav" aria-label="Navegación móvil">
        <button
          type="button"
          aria-current={
            ["library", "journal"].includes(view) ? "page" : undefined
          }
          onClick={() => switchView("library")}
        >
          <Library size={20} aria-hidden="true" />
          <span>Biblioteca</span>
        </button>
        <button
          type="button"
          aria-current={["wishlist", "upcoming"].includes(view) ? "page" : undefined}
          onClick={() => switchView("wishlist")}
        >
          <Heart size={20} aria-hidden="true" />
          <span>Deseos</span>
        </button>
        <button
          type="button"
          aria-current={view === "friends" ? "page" : undefined}
          onClick={() => switchView("friends")}
        >
          <Users size={20} aria-hidden="true" />
          <span>Amigos</span>
        </button>
        <button
          type="button"
          aria-expanded={sidebarOpen}
          aria-controls="journal-full-navigation"
          aria-current={
            ["library", "journal", "wishlist", "upcoming", "friends"].includes(view)
              ? undefined
              : "page"
          }
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <Menu size={20} aria-hidden="true" />
          <span>Más</span>
        </button>
      </nav>
      {(view === "journal" || view === "statistics" || (view === "library" && !seriesActive)) && (
        <CoverGlow cover={glowCover} className="page-glow" />
      )}
      <main className="main">
        <header className="topbar">
          <button
            className="icon-button mobile-only"
            aria-label="Abrir menú"
            aria-expanded={sidebarOpen}
            aria-controls="journal-full-navigation"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            <Menu size={21} />
          </button>
          {gameTheme && !topbarSearch && (
            <div className="now-playing">
              <button type="button" className="now-playing-open" onClick={openNowPlaying}>
                <span aria-hidden="true"><GameThemeArtwork entry={gameTheme.entry} /></span>
                <span className="now-playing-copy">
                  <span>Jugando ahora</span>
                  <strong>{gameTheme.entry.title}</strong>
                </span>
              </button>
              <button
                type="button"
                className="now-playing-settings"
                aria-label="Personalizar Jugando ahora"
                aria-haspopup="dialog"
                title="Personalizar Jugando ahora"
                onClick={(event) => openGameTheme(gameTheme.entry, event.currentTarget)}
              >
                <SlidersHorizontal size={17} aria-hidden="true" />
              </button>
            </div>
          )}
          <GlobalSearch
            records={records}
            offers={offers}
            state={resourceStates.records}
            online={online}
            blocked={dialogsBlocked}
            dirty={inlineEditing.dirty}
            saveError={inlineEditing.error}
            canOpen={() => detailNavigationGuard.current()}
            currentGame={gameColor ? { showing: !topbarSearch, onToggle: toggleTopbarSearch } : undefined}
            onRetry={() => void refreshRecords()}
            onAdd={addEntryTitled}
            onChoose={async (entry, decision) => {
              if (!entry.id || !getRecord(entry.id)) {
                setNotice("La partida ya no está disponible.");
                return false;
              }
              if (inlineEditing.dirty) {
                if (decision === "save") {
                  if (!(await inlineEditing.save())) return false;
                } else if (decision === "discard") inlineEditing.cancel();
                else return false;
              } else inlineEditing.cancel();
              const current = getRecord(entry.id);
              if (!current) {
                setNotice("La partida ya no está disponible.");
                return false;
              }
              const destination = entryDestination(current);
              journalLocation.revealEntry(
                destination.view,
                destination.entryId,
              );
              setSidebarOpen(false);
              return true;
            }}
          />
          <span className="topbar-right">
            <Notebook
              records={records}
              searchDisabled={!online || dialogsBlocked}
              onSearchGame={addEntryTitled}
              onAddFromStore={addEntryFromStore}
              onSaveReminder={saveNotebookReminder}
            />
            <button
              className="notification-count"
              aria-label="Ver notificaciones"
              onClick={() => journalLocation.setNotificationOpen(true)}
            >
              <Bell size={16} />
              {unreadCount ?? "?"}
            </button>
            <span className="avatar">
              {(member?.display_name ?? "G").slice(0, 1).toUpperCase()}
            </span>
          </span>
        </header>
        <div
          className={
            "content" +
            (["library", "journal", "wishlist", "upcoming"].includes(view)
              ? " collection-content"
              : "") +
            (detailEntry ? " has-game-page" : "")
          }
        >
          {["library", "journal"].includes(view) && (
            <LibrarySectionNav
              current={view === "journal" ? "history" : librarySection}
              onNavigate={(section) => {
                if (section === "history") setView("journal");
                else journalLocation.setLibrarySection(section);
              }}
            />
          )}
          {["wishlist", "upcoming"].includes(view) && (
            <WishSectionNav
              current={view === "upcoming" ? "upcoming" : "wishlist"}
              onNavigate={switchView}
            />
          )}
          {view === "library" ? (
            librarySection === "games" ? (
              <LibraryScreenHeader
                location={journalLocation}
                platforms={platforms}
                yearOptions={yearOptions}
                resultsCount={games.length}
                onAdd={addEntry}
              />
            ) : null
          ) : view === "journal" ? (
            <HistoryScreenHeader
              selectedYear={selectedYear}
              resultsCount={games.length}
              onAdd={addEntry}
            />
          ) : view === "wishlist" ? (
            <WishlistScreenHeader
              resultsCount={games.length}
              onAdd={addEntry}
            />
          ) : view === "upcoming" ? (
            <UpcomingScreenHeader
              resultsCount={games.length}
              onAdd={addEntry}
            />
          ) : view === "suggestions" ? (
            <SuggestionsPanelHeader />
          ) : view === "statistics" ? (
            <StatisticsPanelHeader
              recapOpen={recapOpen}
              onCreateRecap={() => setRecapOpen(true)}
            />
          ) : view === "friends" ? (
            <FriendsHeader />
          ) : view === "settings" ? (
            <SettingsScreenHeader />
          ) : null}
          {!online && (
            <div className="banner" role="status">
              Sin conexión. Los precios pueden estar desactualizados.
            </div>
          )}
          {online &&
            warnings.map((warning) => (
              <div className="banner error" role="alert" key={warning.name}>
                {
                  (
                    {
                      records: "Juegos",
                      offers: "Precios",
                      notifications: "Notificaciones",
                    } as Record<string, string>
                  )[warning.name]
                }
                : {warning.message}{" "}
                {warning.stale && "Se conserva la última versión."}
                <button onClick={() => void refreshJournal()}>Reintentar</button>
              </div>
            ))}
          <div className="floating-messages">
            {error && (
              <div className="banner error" role="alert">
                {error}
                <button onClick={() => setError("")} aria-label="Cerrar error">
                  ×
                </button>
              </div>
            )}
            {notice && (
              <div className="banner" role="status">
                {notice}
                <button onClick={() => setNotice("")} aria-label="Cerrar aviso">
                  ×
                </button>
              </div>
            )}
            {undoEntry && (
              <div className="banner" role="status">
                Entrada en Papelera.
                <button
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await performAction(
                        () =>
                          apiRequest("/api/trash", "PATCH", {
                            id: undoEntry.id,
                          }),
                        "Entrada restaurada.",
                      )
                    )
                      setUndoEntry(null);
                  }}
                >
                  Deshacer
                </button>
              </div>
            )}
          </div>
          {online && view !== "settings" && (
            <>
              <BackupStatus details={false} />
              {/* The Drive copy runs through the administrator's Google app. */}
              {member?.role === "admin" && <DriveBackupPanel details={false} />}
            </>
          )}
          <div className="series-page-panel" hidden={!seriesActive}>
            <SeriesManager
              active={seriesActive}
              records={records}
              ready={
                resourceStates.records.checkedAt !== null &&
                !resourceStates.records.error
              }
              disabled={busy || inlineEditing.dirty || inlineEditing.saving}
            />
          </div>
          {seriesActive ? null : view === "settings" ? (
            <SettingsScreen
              online={online}
              isAdmin={member?.role === "admin"}
              appearance={{
                mode: preferences.mode,
                palette: preferences.palette,
                nowPlaying: gameTheme,
                onSave: member?.id ? saveAppearance : undefined,
                onGameColorChange: (color) => {
                  if (gameTheme?.entry.id)
                    void setGameTheme({ entryId: gameTheme.entry.id, color });
                },
              }}
              onNotificationSettingsChanged={refreshJournal}
              onTrashChanged={async () => {
                setUndoEntry(null);
                await refreshJournal();
              }}
              onInviteError={setError}
              friends={{
                myName: member?.display_name ?? "",
                onNameChanged: () => void refreshRecords(),
                onError: setError,
                onNotice: setNotice,
              }}
              dataChecks={{
                records,
                recordsReady: resourceStates.records.checkedAt !== null,
                recordsError: !!resourceStates.records.error,
                blocked:
                  busy ||
                  savingEntry ||
                  inlineEditing.saving ||
                  inlineEditing.dirty,
                dirty: inlineEditing.dirty,
                location: journalLocation,
                onReload: () => void refreshRecords(),
                onView: (entry) => {
                  if (
                    inlineEditing.dirty ||
                    inlineEditing.saving ||
                    busy ||
                    savingEntry
                  )
                    return;
                  const current = getRecord(entry.id ?? "");
                  if (!current) {
                    setNotice("La partida ya no está disponible.");
                    return;
                  }
                  inlineEditing.cancel();
                  const destination = entryDestination(current);
                  journalLocation.revealEntry(
                    destination.view,
                    destination.entryId,
                  );
                },
                onEdit: (entry) => {
                  if (
                    inlineEditing.dirty ||
                    inlineEditing.saving ||
                    busy ||
                    savingEntry
                  )
                    return;
                  const current = getRecord(entry.id ?? "");
                  if (!current) {
                    setNotice("La partida ya no está disponible.");
                    return;
                  }
                  inlineEditing.cancel();
                  openEntry({ ...current });
                },
              }}
              importExport={{
                // The Sheets import reads the administrator's own spreadsheet layout.
                canImport: member?.role === "admin",
                importDisabled: busy || !online,
                onImport: importSheet,
              }}
              steamHours={{
                records,
                offers,
                ready:
                  resourceStates.records.checkedAt !== null &&
                  resourceStates.offers.checkedAt !== null,
                disabled:
                  busy ||
                  !online ||
                  savingEntry ||
                  inlineEditing.dirty ||
                  inlineEditing.saving,
                getRecord,
                onSaved: acceptRecord,
                onNotice: setNotice,
              }}
              recentNotifications={{
                notifications,
                loadError: !!resourceStates.notifications.error,
                markReadDisabled:
                  notificationReadsPending ||
                  !online ||
                  !notificationPageCheckedAt,
                onMarkRead: () =>
                  void readNotifications(
                    { allBefore: notificationPageCheckedAt },
                    unreadCount ?? 0,
                  ).catch(() => undefined),
                onOpenNotification: openNotification,
              }}
            />
          ) : view === "suggestions" ? (
            <SuggestionsPanel
              records={records}
              offers={offers}
              now={releaseNow}
              location={journalLocation}
              ready={resourceStates.records.checkedAt !== null}
              loadError={!!resourceStates.records.error}
              online={online}
              blocked={
                busy ||
                savingEntry ||
                inlineEditing.saving ||
                inlineEditing.dirty
              }
              dirty={inlineEditing.dirty}
              onRetry={() => void refreshRecords()}
              onView={(entry) => {
                if (inlineEditing.dirty || inlineEditing.saving) return;
                const current = getRecord(entry.id ?? "");
                if (!current) {
                  setNotice("La partida ya no está disponible.");
                  return;
                }
                inlineEditing.cancel();
                const destination = entryDestination(current);
                journalLocation.revealEntry(
                  destination.view,
                  destination.entryId,
                );
              }}
              onStart={async (entry) => {
                if (
                  inlineEditing.dirty ||
                  inlineEditing.saving ||
                  busy ||
                  savingEntry
                )
                  return;
                inlineEditing.cancel();
                const saved = await inlineEditing.saveDraft(
                  entry,
                  { ...entry, status: "playing" },
                  entry.status === "paused" ? "Retomar juego" : "Empezar juego",
                );
                if (saved?.id) journalLocation.revealEntry("library", saved.id);
              }}
            />
          ) : view === "statistics" ? (
            <StatisticsPanel
              records={records}
              location={journalLocation}
              recordsReady={resourceStates.records.checkedAt !== null}
              recordsError={!!resourceStates.records.error}
              recapOpen={recapOpen}
              onCloseRecap={closeRecap}
            />
          ) : view === "friends" ? (
            <FriendsView
              online={online}
              onManage={() => {
                switchView("settings");
                requestAnimationFrame(() =>
                  document.getElementById("settings-friends")?.scrollIntoView({ block: "start" }),
                );
              }}
            />
          ) : (
            <>
              {view === "library" ? (
                <LibraryScreen
                  collection={collection}
                  detailEntryId={detailEntryId}
                  nowPlaying={gameTheme?.entry.id === detailEntry?.id}
                  onPersonalizeNowPlaying={
                    gameTheme && gameTheme.entry.id === detailEntry?.id
                      ? (trigger) => openGameTheme(gameTheme.entry, trigger)
                      : undefined
                  }
                  onSetNowPlaying={
                    member?.id && detailEntry?.id
                      ? () => selectGameTheme(detailEntry)
                      : undefined
                  }
                  detail={
                    detailEntry
                      ? {
                          entry: detailEntry,
                          revision: detailEditorRevision,
                          saving: savingEntry || inlineEditing.saving,
                          actionError: error,
                          offers: offers.filter((o) => o.game_id === detailEntry.gameId),
                          busy,
                          online,
                          inlineBlocked: inlineEditing.dirty || inlineEditing.saving,
                          onDirtyChange: setDetailDraftDirty,
                          onSessionDraftChange: setDetailSessionDraft,
                          backRequestRef: detailBackRequest,
                          onClose: closeLibraryDetail,
                          onSave: async (entry, targets) => {
                            await saveEntry(entry, false, targets);
                          },
                          onDelete: async () => {
                            if (!online) {
                              setError("Eliminar requiere conexión.");
                              return false;
                            }
                            const current = getRecord(detailEntryId) ?? detailEntry;
                            const removed = await performAction(async () => {
                              await apiRequest("/api/records", "DELETE", {
                                id: current.id,
                                expected: current.updated_at,
                              });
                              // Close it first, so it does not look like the game went missing.
                              returnToList.current = true;
                              flushSync(() => setDetailEntryId(""));
                              removeRecord(current.id!);
                            });
                            if (removed) {
                              // Drops the warning about the open game going missing.
                              setNotice("");
                              setUndoEntry({
                                id: current.id!,
                                expires: Date.now() + 10000,
                              });
                              setEditingEntry(null);
                              setDetailEntryId("");
                            }
                            return removed;
                          },
                          runAction: performAction,
                        }
                      : undefined
                  }
                />
              ) : (
                <>
                  <JournalToolbar
                    location={journalLocation}
                    platforms={platforms}
                    yearOptions={yearOptions}
                    busy={busy}
                    refreshing={refreshingPrices}
                    onRefresh={async () => {
                      if (busy || refreshInFlight.current) return;
                      refreshInFlight.current = true;
                      setRefreshingPrices(true);
                      try {
                        await performAction(
                          () => apiRequest("/api/refresh", "POST", {}),
                          "Precios consultados.",
                        );
                      } finally {
                        refreshInFlight.current = false;
                        setRefreshingPrices(false);
                      }
                    }}
                  />
                  {view === "journal" ? (
                    <HistoryScreen collection={collection} />
                  ) : view === "wishlist" ? (
                    <WishlistScreen collection={collection} />
                  ) : (
                    <UpcomingScreen collection={collection} />
                  )}
                </>
              )}
              {["library", "journal"].includes(view) && (
                <JournalCollectionSummary
                  summary={summary}
                  view={view}
                  selectedYear={selectedYear}
                />
              )}
            </>
          )}
        </div>
      </main>
      <InlineEditBar
        edit={inlineEditing}
        onReturn={() => {
          if (inlineEditing.active)
            journalLocation.revealEntry(
              inlineEditing.active.view,
              inlineEditing.active.entry.id ?? "",
            );
        }}
      />
      <NotificationDrawer
        location={journalLocation}
        online={online}
        version={notificationsCheckedAt}
        readNotifications={readNotifications}
        waitForNotificationReads={waitForNotificationReads}
        observeNotificationReads={observeNotificationReads}
        readsPending={notificationReadsPending}
        onOpenNotification={openNotification}
      />
      {quickEntry && (
        <QuickEditor
          key={quickEntry.id}
          entry={quickEntry}
          online={online}
          saving={inlineEditing.saving}
          actionError={inlineEditing.error}
          onClose={() => setQuickEntry(null)}
          onSave={async (base, draft) =>
            !!(await inlineEditing.saveDraft(base, draft, "Edición rápida"))
          }
          onFull={(base, draft) => {
            inlineEditing.cancel();
            setEditingEntry(base);
            setEditingDraft(draft);
            setQuickEntry(null);
          }}
          onRestoreFocus={() => {
            const button = Array.from(
              document.querySelectorAll<HTMLButtonElement>(
                "[data-quick-edit-id]",
              ),
            ).find(
              (node) =>
                node.dataset.quickEditId === quickEntry.id &&
                node.getClientRects().length > 0,
            );
            (
              button ??
              document.querySelector<HTMLButtonElement>(
                ".global-search-trigger",
              )
            )?.focus({ preventScroll: true });
          }}
        />
      )}
      {themeEntry && themeEntryId && (
        <GameThemeDialog
          key={themeEntryId}
          entry={themeEntry}
          appliedColor={appliedThemeColor}
          onApply={async (color) => {
            if (await setGameTheme({ entryId: themeEntryId, color })) setThemeDraft(null);
          }}
          onRemove={appliedThemeColor ? async () => {
            if (await setGameTheme(null)) setThemeDraft(null);
          } : undefined}
          onClose={() => setThemeDraft(null)}
          onCustomizePalette={() => {
            setThemeDraft(null);
            switchView("settings");
          }}
          onReturnFocus={() => {
            const trigger = themeTrigger.current;
            // In order of preference: the open game's own button comes before the search.
            const fallback = [
              ".now-playing-settings",
              ".library-use-theme button",
              ".global-search-toggle",
              ".global-search-trigger:not(:disabled)",
            ].flatMap((selector) =>
              Array.from(document.querySelectorAll<HTMLButtonElement>(selector)),
            ).find((button) => button.getClientRects().length > 0);
            (trigger?.getClientRects().length ? trigger : fallback)?.focus();
          }}
        />
      )}
      {editingEntry && !detailEntryId && (
        <EntryEditor
          key={editingEntry.id ?? "new"}
          entry={editingEntry}
          initialDraft={editingDraft}
          initialStorePage={editingStorePage}
          saving={savingEntry || inlineEditing.saving}
          actionError={error}
          offers={offers.filter((o) => o.game_id === editingEntry.gameId)}
          busy={busy}
          online={online}
          onClose={() => {
            const restoreId = restoreNotebookEditorFocus.current
              ? editingEntry.id
              : undefined;
            restoreNotebookEditorFocus.current = false;
            setEditingEntry(null);
            if (restoreId)
              requestAnimationFrame(() => {
                const button = Array.from(
                  document.querySelectorAll<HTMLButtonElement>(
                    "[data-notebook-full-edit-id]",
                  ),
                ).find(
                  (node) =>
                    node.dataset.notebookFullEditId === restoreId &&
                    node.getClientRects().length > 0,
                );
                button?.focus({ preventScroll: true });
              });
          }}
          onSave={async (entry, targets) => {
            await saveEntry(entry, false, targets);
          }}
          onDelete={async () => {
            if (!online) {
              setError("Eliminar requiere conexión.");
              return false;
            }
            const removed = await performAction(async () => {
              await apiRequest("/api/records", "DELETE", {
                id: editingEntry.id,
                expected: editingEntry.updated_at,
              });
              removeRecord(editingEntry.id!);
            });
            if (removed) {
              setUndoEntry({
                id: editingEntry.id!,
                expires: Date.now() + 10000,
              });
              setEditingEntry(null);
            }
            return removed;
          }}
          runAction={performAction}
          view={view}
          onReleaseFound={async (release) => {
            if (view !== "upcoming" || editingEntry.status !== "upcoming")
              return null;
            const saved = await inlineEditing.saveDraft(
              editingEntry,
              { ...editingEntry, ...release },
              "Fecha de lanzamiento",
            );
            if (saved)
              setEditingEntry((current) =>
                current &&
                current.id === editingEntry.id &&
                current.updated_at === editingEntry.updated_at
                  ? saved
                  : current,
              );
            return saved;
          }}
        />
      )}
      {duplicate && (
        <DuplicateWarning
          editing={!!duplicate.candidate.id}
          matches={duplicate.matches}
          records={records}
          busy={busy}
          onClose={() => setDuplicate(null)}
          onOpen={(record) => {
            setDuplicate(null);
            setEditingEntry(record);
          }}
          onReplay={(record) =>
            void saveEntry(
              {
                ...duplicate.candidate,
                id: undefined,
                gameId: record.gameId,
                updated_at: undefined,
              },
              true,
              duplicate.offerTargets,
            )
          }
          onConfirm={() =>
            void saveEntry(duplicate.candidate, true, duplicate.offerTargets)
          }
        />
      )}
      {batch && (
        <ImportReviewDialog
          batch={batch}
          resolutions={resolutions}
          setResolutions={setResolutions}
          busy={busy}
          performAction={performAction}
          onClose={() => setBatch(null)}
        />
      )}
    </div>
  );
}
