"use client";
import { setSettingsModuleOpen } from "@/features/settings/open-settings-modules";
import { SettingsScreen, SettingsScreenHeader } from "@/features/settings/settings-screen";
import { useJournalPalette } from "@/features/settings/use-journal-palette";
import { useMemberAppearance, type MemberAppearance } from "@/features/settings/use-member-appearance";
import {
  SuggestionsPanel,
  SuggestionsPanelHeader,
} from "@/features/suggestions/suggestions-panel";
import { FriendsHeader, FriendsView } from "@/features/friends/friends-view";
import { QuickEditor } from "./mobile/quick-editor";
import type { SearchDecision, SearchTarget } from "@/features/search/global-search";
import { entryDestination } from "@/features/journal/entry-destination";
import { useInlineEditing } from "./use-inline-editing";
import { InlineEditBar } from "./inline/inline-edit-bar";
import type { StoreSearchResult } from "@/features/stores/store-search";
import { useNotificationNavigation } from "@/features/notifications/use-notification-navigation";
import { DuplicateWarning } from "@/features/entries/duplicate-warning";
import { unsavedWork } from "@/lib/unsaved-work";
import { useIsUnsaved, useUnsavedWork } from "@/hooks/use-unsaved-work";
import {
  menuViewOf,
  type JournalLocation,
  type JournalView,
} from "@/features/journal/journal-location";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { disablePush } from "@/features/notifications/push-client";
import { releaseHasArrived } from "@/lib/releases";
import { UpcomingScreen, UpcomingScreenHeader } from "@/features/upcoming/upcoming-screen";
import { browserClient } from "@/lib/supabase/client";
import { emptyRecord } from "@/lib/types";
import { useJournalCollection } from "./use-journal-collection";
import { useJournalData, type InitialJournal } from "./use-journal-data";
import { useJournalLocation } from "./use-journal-location";
import { JournalNavigation, MenuButton } from "./journal-navigation";
import { JournalTopbar } from "./journal-topbar";
import { discountedGameIds } from "@/features/wishlist/wishlist-display";
import { WishlistScreen, WishlistScreenHeader } from "@/features/wishlist/wishlist-screen";
import {
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useCallback, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { DriveBackupPanel } from "@/features/settings/drive-backup-panel";
import { BackupStatus } from "@/features/settings/backup-status";
import { EntryEditor } from "@/features/entries/entry-editor";
import { useEntryRemoval } from "@/features/entries/use-entry-removal";
import { useEntrySaving } from "@/features/entries/use-entry-saving";
import { ImportReviewDialog } from "@/features/imports/import-review-dialog";
import { useSheetImport } from "@/features/imports/use-sheet-import";
import { saveReminder } from "@/features/notebook/save-reminder";
import { usePriceRefresh } from "@/features/stores/use-price-refresh";
import { useCurrentMinute } from "@/hooks/use-current-minute";
import { JournalMessages } from "./journal-messages";
import { useJournalColumns } from "./journal-columns";
import {
  JournalCollectionSummary,
} from "./journal-collection-panel";
import { JournalToolbar } from "./journal-toolbar";
import { HistoryScreen, HistoryScreenHeader } from "@/features/library/history/history-screen";
import { LibraryScreen, LibraryScreenHeader } from "@/features/library/library-screen";
import { LibrarySectionNav, WishSectionNav } from "@/features/library/library-section-nav";
import { useGamePage } from "@/features/library/use-game-page";
import { useGameTheme } from "@/features/library/use-game-theme";
import {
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

export function JournalApp({
  initialLocation,
  initialAppearance,
  initialJournal,
}: {
  initialLocation?: JournalLocation;
  initialAppearance?: MemberAppearance | null;
  initialJournal?: InitialJournal | null;
} = {}) {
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
  const closeNotice = useCallback(() => setNotice(""), [setNotice]);
  /** The one question before anything closes the current screen. */
  const canLeave = useCallback(() => {
    const reason = unsavedWork.reasonToStay();
    if (reason) setNotice(reason);
    return !reason;
  }, [setNotice]);
  const journalLocation = useJournalLocation(initialLocation, canLeave);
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
  const { preferences, saveAppearance } = useMemberAppearance(
    member?.id, setNotice, initialAppearance,
  );
  const { gameTheme, setGameTheme, selectGameTheme } = useGameTheme(
    member?.id, records, preferences.game, (game, expectedGame) => saveAppearance({ game }, expectedGame),
  );
  // The pinned game's record arrives after the first paint; its color is already known.
  const gameColor = gameTheme?.color ?? (loading ? preferences.game?.color : undefined);
  useJournalPalette(preferences.palette);
  const [themeDraft, setThemeDraft] = useState<{
    memberId: string;
    entryId: string;
    trigger: HTMLButtonElement;
  } | null>(null);
  const themeEntry = themeDraft && themeDraft.memberId === member?.id
    ? getRecord(themeDraft.entryId)
    : undefined;
  const appliedThemeColor = gameTheme && gameTheme.entry.id === themeDraft?.entryId
    ? gameTheme.color
    : undefined;
  function openGameTheme(entry: JournalEntry, trigger: HTMLButtonElement) {
    if (!member?.id || !entry.id) return;
    setThemeDraft({ memberId: member.id, entryId: entry.id, trigger });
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
  const releaseNow = useCurrentMinute(view === "upcoming" || view === "suggestions");
  const gamePage = useGamePage({
    location: journalLocation,
    getRecord,
    recordsKnown:
      !loading && !!resourceStates.records.checkedAt && !resourceStates.records.error,
    onMissing: useCallback(
      () => setNotice("La partida ya no está disponible."),
      [setNotice],
    ),
  });
  const { id: detailEntryId, entry: detailEntry } = gamePage;
  const { setDetailEntry } = journalLocation;
  const detailDraftDirty = useIsUnsaved("game");
  const [recapOpen, setRecapOpen] = useState(false);
  const closeRecap = useCallback(() => setRecapOpen(false), []);
  const [detailEditorRevision, setDetailEditorRevision] = useState(0);
  const prices = usePriceRefresh(performAction, busy);
  /** The entry open in the editing dialog. */
  const [editor, setEditor] = useState<{
    entry: JournalEntry;
    /** Changes that began in another editor. */
    draft?: JournalEntry;
    /** A store page chosen before the editor opened, such as from the notebook. */
    storePage?: StoreSearchResult;
    /** The tab to start on. */
    tab?: "sessions";
  } | null>(null);
  /** Where a game's page starts, and how many times a tab was asked for. */
  const [pageStart, setPageStart] = useState<{ tab?: "sessions"; count: number }>({ count: 0 });
  const [quickEntry, setQuickEntry] = useState<JournalEntry | null>(null);
  const removal = useEntryRemoval({ online, performAction, removeRecord, setError });
  const entrySaving = useEntrySaving({
    records,
    offers,
    performAction,
    setError,
    onSaved() {
      if (detailEntryId) setDetailEditorRevision((revision) => revision + 1);
      else setEditor(null);
    },
  });
  /** Something is being saved, so nothing else can start. */
  const saving = busy || entrySaving.saving || inlineEditing.saving;
  /** The same, or a cell is still being edited. */
  const editing = saving || inlineEditing.dirty;
  useUnsavedWork(
    "gameCell",
    !!detailEntryId &&
      (inlineEditing.dirty || inlineEditing.saving || entrySaving.saving),
  );
  const openEntry = useCallback(
    (entry: JournalEntry, storePage?: StoreSearchResult) => {
      if (!canLeave()) return;
      setDetailEntry("");
      setEditor({ entry, storePage });
    },
    [canLeave, setDetailEntry],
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
  /** The saved version of a game that is about to be opened, when it can be. */
  function entryToOpen(entry: JournalEntry) {
    if (editing) {
      setNotice("Guardá o cancelá la edición actual antes de abrir otra.");
      return;
    }
    const current = getRecord(entry.id ?? "");
    if (!current) {
      setNotice("La partida ya no está disponible.");
      return;
    }
    inlineEditing.cancel();
    return current;
  }
  /** Shows a game in the list it belongs to. */
  function revealInList(entry: JournalEntry) {
    const { view, entryId } = entryDestination(entry);
    return journalLocation.revealEntry(view, entryId);
  }
  function showGamePage(entry: JournalEntry, tab?: "sessions") {
    // Counting makes an open page start again on the tab that was asked for.
    setPageStart((last) => ({ tab, count: tab ? last.count + 1 : last.count }));
    gamePage.open(entry.id ?? entry.sourceKey);
    setEditor(null);
  }
  function openGamePage(entry: JournalEntry) {
    const current = entryToOpen(entry);
    if (!current || !canLeave()) return false;
    showGamePage(current);
    return true;
  }
  function openNowPlaying() {
    if (!gameTheme || !canLeave()) return;
    if (gameTheme.entry.id !== detailEntryId && !openGamePage(gameTheme.entry)) return;
    setSidebarOpen(false);
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(".library-notebook-back")?.focus();
    });
  }
  async function signOut() {
    const reason = unsavedWork.reasonNotToSignOut();
    if (reason) return setNotice(reason);
    try {
      await disablePush().catch(() => {});
      const result = await browserClient().auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      location.assign("/login");
    } catch {
      setError("No se pudo cerrar sesión. Conectate y volvé a intentarlo.");
    }
  }
  function saveNotebookReminder(id: string, reminder: string, previous: string) {
    return saveReminder(
      { id, reminder, previous },
      {
        getRecord,
        acceptRecord,
        refreshRecords,
        isBeingEdited: (id) =>
          saving ||
          (detailDraftDirty && detailEntryId === id) ||
          (inlineEditing.dirty && inlineEditing.active?.entry.id === id),
      },
    );
  }
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sheetImport = useSheetImport({ setBusy, setError });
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
  const discountedGames = useMemo(() => discountedGameIds(offers), [offers]);
  const discountedWishes = records.filter(
    ({ status, gameId }) => status === "wishlist" && discountedGames.has(gameId ?? ""),
  ).length;
  function entryRowClass(record: JournalEntry): string | undefined {
    if (view === "library" && record.status === "playing")
      return "library-playing";
    if (view === "upcoming" && releaseHasArrived(record, releaseNow))
      return "upcoming-released";
    if (view === "wishlist" && discountedGames.has(record.gameId ?? ""))
      return "wishlist-discounted";
    return undefined;
  }
  // Preserve table cell component identities while calling the current navigation guards.
  const openColumnEntryRef = useRef<(entry: JournalEntry) => void>(() => {});
  openColumnEntryRef.current = (entry) => {
    if (view === "library") openGamePage(entry);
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
    refreshing: prices.refreshing,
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
  function switchView(v: JournalView) {
    const changed =
      v === "library" ? journalLocation.setLibrarySection("games") : setView(v);
    if (!changed) return;
    window.scrollTo(0, 0);
    setSidebarOpen(false);
  }
  const menuView = menuViewOf(view);
  /** Goes to a game found by the search, after deciding what to do with an edited cell. */
  async function showSearchResult(
    entry: JournalEntry,
    target: SearchTarget,
    decision?: SearchDecision,
  ) {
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
    // Games to buy or to come have no page: they show in their list, and their
    // sessions in the full form.
    const played = current.status !== "wishlist" && current.status !== "upcoming";
    if (target !== "list" && !canLeave()) return false;
    if (target !== "list" && played)
      showGamePage(current, target === "sessions" ? "sessions" : undefined);
    else {
      if (!revealInList(current)) return false;
      if (target === "sessions") setEditor({ entry: { ...current }, tab: "sessions" });
    }
    setSidebarOpen(false);
    return true;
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
      refreshing: prices.refreshing,
      entryRowClass,
      focusedEntry: journalLocation.focusedEntry,
      onQuickEdit: (entry: JournalEntry) => {
        if (view === "library") {
          openGamePage(entry);
          return;
        }
        const current = entryToOpen(entry);
        if (current) setQuickEntry({ ...current });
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
    saving ||
    !!editor ||
    !!quickEntry ||
    !!sheetImport.batch ||
    !!entrySaving.duplicate ||
    journalLocation.notificationOpen;
  return (
    <div
      className={
        "app-shell notebook-app" +
        (menuView === "library" ? " notebook-library" : "") +
        (gameColor ? " has-game-theme" : "")
      }
      style={gameColor ? gameThemeStyle(gameColor) : undefined}
    >
      <JournalNavigation
        view={view}
        memberName={member?.display_name ?? "Game Journal"}
        discountedWishes={discountedWishes}
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        onNavigate={switchView}
        onSignOut={() => void signOut()}
      />
      {(view === "journal" || view === "statistics" || (view === "library" && !seriesActive)) && (
        <CoverGlow cover={glowCover} className="page-glow" />
      )}
      <main className="main">
        <JournalTopbar
          menuButton={
            <MenuButton
              open={sidebarOpen}
              onToggle={() => setSidebarOpen(!sidebarOpen)}
            />
          }
          currentGame={gameTheme?.entry}
          hasCurrentGame={!!gameColor}
          onOpenCurrentGame={openNowPlaying}
          onPersonalizeCurrentGame={(trigger) => {
            if (gameTheme) openGameTheme(gameTheme.entry, trigger);
          }}
          online={online}
          onSessionAdded={(gameTitle) => setNotice(`Sesión de ${gameTitle} agregada.`)}
          search={{
            records,
            offers,
            state: resourceStates.records,
            online,
            blocked: dialogsBlocked,
            dirty: inlineEditing.dirty,
            saveError: inlineEditing.error,
            canOpen: canLeave,
            onRetry: () => void refreshRecords(),
            onAdd: addEntryTitled,
            onChoose: showSearchResult,
          }}
          notebook={
            <Notebook
              records={records}
              searchDisabled={!online || dialogsBlocked}
              onSearchGame={addEntryTitled}
              onAddFromStore={addEntryFromStore}
              onSaveReminder={saveNotebookReminder}
            />
          }
          unreadCount={unreadCount}
          onOpenNotifications={() => journalLocation.setNotificationOpen(true)}
          memberName={member?.display_name}
        />
        <div
          className={
            "content" +
            (menuView === "library" || menuView === "wishlist"
              ? " collection-content"
              : "") +
            (detailEntry ? " has-game-page" : "")
          }
        >
          {menuView === "library" && (
            <LibrarySectionNav
              current={view === "journal" ? "history" : librarySection}
              onNavigate={(section) => {
                if (section === "history") setView("journal");
                else journalLocation.setLibrarySection(section);
              }}
            />
          )}
          {menuView === "wishlist" && (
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
          <JournalMessages
            online={online}
            warnings={warnings}
            onRetry={() => void refreshJournal()}
            error={error}
            onCloseError={() => setError("")}
            notice={notice}
            onCloseNotice={closeNotice}
            undo={
              removal.canUndo
                ? { disabled: busy, onUndo: () => void removal.undo() }
                : undefined
            }
          />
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
              disabled={editing}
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
                removal.forgetUndo();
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
                blocked: editing,
                dirty: inlineEditing.dirty,
                location: journalLocation,
                onReload: () => void refreshRecords(),
                onView: (entry) => {
                  const current = entryToOpen(entry);
                  if (current) revealInList(current);
                },
                onEdit: (entry) => {
                  const current = entryToOpen(entry);
                  if (current) openEntry({ ...current });
                },
              }}
              importExport={{
                // The Sheets import reads the administrator's own spreadsheet layout.
                canImport: member?.role === "admin",
                importDisabled: busy || !online,
                onImport: sheetImport.start,
              }}
              steamHours={{
                records,
                offers,
                ready:
                  resourceStates.records.checkedAt !== null &&
                  resourceStates.offers.checkedAt !== null,
                disabled: !online || editing,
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
              blocked={editing}
              dirty={inlineEditing.dirty}
              onRetry={() => void refreshRecords()}
              onView={(entry) => {
                const current = entryToOpen(entry);
                if (current) revealInList(current);
              }}
              onStart={async (entry) => {
                if (editing) return;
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
              me={member?.id ? { id: member.id, name: member.display_name } : null}
              records={records}
              recordsReady={resourceStates.records.checkedAt !== null}
              online={online}
              onAddWish={addEntryTitled}
              onOpenGame={openGamePage}
              onManage={() => {
                setSettingsModuleOpen("friends", true);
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
                  records={records}
                  onOpenGame={openGamePage}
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
                          revision: `${detailEditorRevision}-${pageStart.count}`,
                          initialTab: pageStart.tab,
                          saving: entrySaving.saving || inlineEditing.saving,
                          actionError: error,
                          offers: offers.filter((o) => o.game_id === detailEntry.gameId),
                          busy,
                          online,
                          inlineBlocked: inlineEditing.dirty || inlineEditing.saving,
                          onClose: gamePage.close,
                          onSave: entrySaving.save,
                          onDelete: async () => {
                            const removed = await removal.remove(
                              getRecord(detailEntryId) ?? detailEntry,
                              // Close it first, so it does not look like the game went missing.
                              () => flushSync(gamePage.backToList),
                            );
                            // Drops the warning about the open game going missing.
                            if (removed) setNotice("");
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
                    refreshing={prices.refreshing}
                    onRefresh={prices.refresh}
                  />
                  {view === "journal" ? (
                    <HistoryScreen collection={collection} records={records} />
                  ) : view === "wishlist" ? (
                    <WishlistScreen collection={collection} />
                  ) : (
                    <UpcomingScreen collection={collection} />
                  )}
                </>
              )}
              {menuView === "library" && (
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
          if (detailEntryId)
            // The open game keeps the cell on its own page.
            document
              .querySelector<HTMLElement>("[data-inline-input]")
              ?.focus();
          else if (inlineEditing.active)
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
          records={records}
          online={online}
          saving={inlineEditing.saving}
          actionError={inlineEditing.error}
          onClose={() => setQuickEntry(null)}
          onSave={async (base, draft) =>
            !!(await inlineEditing.saveDraft(base, draft, "Edición rápida"))
          }
          onFull={(base, draft) => {
            inlineEditing.cancel();
            setEditor({ entry: base, draft });
            setQuickEntry(null);
          }}
        />
      )}
      {themeEntry && themeDraft && (
        <GameThemeDialog
          key={themeDraft.entryId}
          entry={themeEntry}
          trigger={themeDraft.trigger}
          appliedColor={appliedThemeColor}
          onApply={async (color) => {
            if (await setGameTheme({ entryId: themeDraft.entryId, color })) setThemeDraft(null);
          }}
          onRemove={appliedThemeColor ? async () => {
            if (await setGameTheme(null)) setThemeDraft(null);
          } : undefined}
          onClose={() => setThemeDraft(null)}
          onCustomizePalette={() => {
            setThemeDraft(null);
            setSettingsModuleOpen("appearance", true);
            switchView("settings");
          }}
        />
      )}
      {editor && !detailEntryId && (
        <EntryEditor
          key={editor.entry.id ?? "new"}
          entry={editor.entry}
          initialDraft={editor.draft}
          initialStorePage={editor.storePage}
          initialTab={editor.tab}
          saving={entrySaving.saving || inlineEditing.saving}
          actionError={error}
          offers={offers.filter((o) => o.game_id === editor.entry.gameId)}
          busy={busy}
          online={online}
          onClose={() => setEditor(null)}
          onSave={entrySaving.save}
          onDelete={async () => {
            const removed = await removal.remove(editor.entry);
            if (removed) setEditor(null);
            return removed;
          }}
          runAction={performAction}
          view={view}
          onReleaseFound={async (release) => {
            const { entry } = editor;
            if (view !== "upcoming" || entry.status !== "upcoming") return null;
            const saved = await inlineEditing.saveDraft(
              entry,
              { ...entry, ...release },
              "Fecha de lanzamiento",
            );
            if (saved)
              setEditor((current) =>
                current &&
                current.entry.id === entry.id &&
                current.entry.updated_at === entry.updated_at
                  ? { ...current, entry: saved }
                  : current,
              );
            return saved;
          }}
        />
      )}
      {entrySaving.duplicate && (
        <DuplicateWarning
          editing={!!entrySaving.duplicate.candidate.id}
          matches={entrySaving.duplicate.matches}
          records={records}
          busy={busy}
          onClose={entrySaving.dismissDuplicate}
          onOpen={(entry) => {
            entrySaving.dismissDuplicate();
            setEditor({ entry });
          }}
          onReplay={(record) => void entrySaving.saveAsReplayOf(record)}
          onConfirm={() => void entrySaving.saveAnyway()}
        />
      )}
      {sheetImport.batch && (
        <ImportReviewDialog
          batch={sheetImport.batch}
          busy={busy}
          performAction={performAction}
          onClose={sheetImport.close}
        />
      )}
    </div>
  );
}
