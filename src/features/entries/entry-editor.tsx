"use client";
import {
  offerTargetChanges,
  type OfferTargetUpdate,
} from "@/features/stores/target-draft";
import { renderDiscardEntryChangesDialog } from "./editor/discard-entry-changes-dialog";
import {
  deleteEntryErrorMessage,
  renderDeleteEntryDialog,
} from "./editor/delete-entry-dialog";
import { renderEntryEditorDialog } from "./editor/entry-editor-dialog";
import {
  EntryEditorForm,
  entryEditorTabs,
  invalidOfferTargetMessage,
  EditorTabList,
} from "./editor/entry-editor-form";
import { renderEntryStartDialog } from "./editor/entry-start-dialog";
import { StoreConflictDialog } from "./editor/store-conflict-dialog";
import {
  comparableTitle,
  storePreviewConflicts,
  type StorePreviewConflict,
  type StorePreviewConflictField,
} from "./store-preview-conflicts";
import { QuickAddForm } from "./editor/quick-add-form";
import {
  storePreviewSchema,
  type StorePreview,
} from "@/features/stores/store-preview-contract";
import { apiRequest } from "@/lib/api-client";
import { usePlaySessions } from "@/features/sessions/use-play-sessions";
import {
  restoreStoreCover,
  storeCoverSourcePages,
} from "@/features/stores/restore-store-cover";
import { periodAfterDateEdits } from "@/lib/journal/entry-period";
import { datesAfterStatusChange, defaultNewEntryStatus, statusAfterDateEdits, storeEntryStatus } from "@/lib/journal/entry-status";
import { parseRelease, recordRelease, unknownReleaseDate } from "@/lib/releases";
import { releaseSchema } from "@/lib/validation";
import { upcomingReleaseUpdate } from "@/features/stores/upcoming-release";
import type { StoreSearchResult } from "@/features/stores/store-search";
import type { JournalView } from "@/lib/journal/journal-location";
import type {
  JournalEntry,
  PerformJournalAction,
} from "@/lib/journal/journal-types";

import type { Offer } from "@/lib/types";
import {
  coverImageUrlSchema,
  coverSchema,
  mergeProviderCover,
} from "@/lib/covers";
import { useEffect, useId, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { ScoringGuideButton } from "@/features/settings/scoring-guide-dialog";
import { EntryActionsMenu } from "./entry-actions-menu";
import { playPageTurn, reducedMotion, snapshotPage, type PageSnapshot } from "./editor/page-turn";

import { type PriceHistory } from "@/lib/contracts";

export function EntryEditor({
  entry,
  initialDraft,
  initialStorePage,
  offers,
  busy,
  saving: savingEntry = false,
  onClose,
  onSave,
  onDelete,
  runAction,
  actionError,
  online = true,
  view,
  onReleaseFound,
  embedded = false,
  summaryContent,
  onDirtyChange,
  onSessionDraftChange,
  inlineBlocked = false,
  backRequestRef,
}: {
  entry: JournalEntry;
  initialDraft?: JournalEntry;
  /** Loads this store page at once, as if it was picked in the store search. */
  initialStorePage?: StoreSearchResult;
  actionError?: string;
  online?: boolean;
  view: JournalView;
  onReleaseFound?: (release: { release: string; year: number }) => Promise<JournalEntry | null>;
  embedded?: boolean;
  summaryContent?: ReactNode;
  onDirtyChange?: (dirty: boolean) => void;
  /** Reports a typed play session that is not saved; it never blocks the entry. */
  onSessionDraftChange?: (pending: boolean) => void;
  inlineBlocked?: boolean;
  backRequestRef?: MutableRefObject<(() => void) | null>;
  offers: Offer[];
  busy: boolean;
  saving?: boolean;
  onClose: () => void;
  onSave: (entry: JournalEntry, targets?: OfferTargetUpdate[]) => Promise<void>;
  onDelete: () => Promise<boolean>;
  runAction: PerformJournalAction;
}) {
  const [activeTab, setActiveTab] = useState(embedded ? "summary" : "main");
  const sessions = usePlaySessions(entry.id, activeTab === "sessions");
  const [savingSessions, setSavingSessions] = useState(false);
  const saving = savingEntry || savingSessions;
  const statusExplicitlyChosen = useRef(initialDraft?.status !== undefined);
  const [draft, setDraft] = useState(() => {
    const initial = { ...entry, ...initialDraft };
    if (!initialDraft?.status && !initial.id && !initial.gameId)
      initial.status = defaultNewEntryStatus(initial);
    return initial;
  });
  const draftRef = useRef(draft);
  const baselineRef = useRef(entry);
  const dateStatusBaseline = useRef(entry);
  // Keep previews separate from manual dates; the server assigns automatic dates on save.
  const displayedStatus = statusAfterDateEdits(draft, dateStatusBaseline.current);
  const displayedDraft = {
    ...draft,
    status: displayedStatus,
    ...datesAfterStatusChange(
      { ...draft, status: displayedStatus },
      entry.id ? entry : undefined,
    ),
  };
  draftRef.current = draft;
  useEffect(() => {
    if (!embedded) return;
    if (JSON.stringify(draftRef.current) === JSON.stringify(baselineRef.current)) {
      baselineRef.current = entry;
      dateStatusBaseline.current = entry;
      setDraft(entry);
    }
  }, [entry, embedded]);
  const [targetDrafts, setTargetDrafts] = useState<Record<string, string>>({});
  const [targetError, setTargetError] = useState("");
  const targetChanges = offerTargetChanges(offers, targetDrafts);
  const setTargetDraft = (id: string, value: string) => {
    setTargetDrafts((current) => ({ ...current, [id]: value }));
    setTargetError("");
  };
  async function saveDraft(candidate: JournalEntry) {
    if (busy || saving || coverRestoreBusy || sessions.busy) return;
    if (targetChanges.invalidOfferId) {
      setTargetError(invalidOfferTargetMessage);
      setActiveTab("main");
      requestAnimationFrame(() =>
        document
          .getElementById(targetChanges.invalidOfferId + "-target")
          ?.focus(),
      );
      return;
    }
    setTargetError("");
    if (sessions.pending) {
      setSavingSessions(true);
      const saved = await sessions.savePending();
      setSavingSessions(false);
      if (!saved) {
        setActiveTab("sessions");
        return;
      }
    }
    await onSave(candidate, targetChanges.updates);
  }
  const [step, setStep] = useState<"choose" | "page" | "search" | "quick" | "editor">(
    entry.id || entry.gameId ? "editor" : "choose",
  );
  const [storePreview, setStorePreview] = useState<StorePreview | null>(null);
  const [coverRestoreBusy, setCoverRestoreBusy] = useState(false);
  const [coverRestoreError, setCoverRestoreError] = useState("");
  const [coverRestoreStatus, setCoverRestoreStatus] = useState("");
  async function resetCover() {
    setCoverRestoreError("");
    setCoverRestoreStatus("");
    const current = draft.cover;
    if (current?.overrideUrl && current.providerUrl) {
      updateDraftField("cover", {
        providerUrl: current.providerUrl,
        ...(current.provider ? { provider: current.provider } : {}),
      });
      setCoverRestoreStatus(
        "Portada de tienda restablecida. Guardá la entrada para conservar el cambio.",
      );
      return;
    }
    if (current?.providerUrl) {
      setCoverRestoreStatus("La portada ya es la de la tienda.");
      return;
    }
    if (!storeCoverSourcePages(draft.pages ?? []).length) {
      setCoverRestoreError(
        "No hay una página de tienda guardada. Agregá un enlace compatible para recuperar la portada.",
      );
      return;
    }
    setCoverRestoreBusy(true);
    try {
      const restored = await restoreStoreCover(
        current,
        draft.pages ?? [],
        (url) =>
          apiRequest("/api/store-preview", "POST", { url }, storePreviewSchema),
      );
      if (restored?.providerUrl && restored !== current) {
        updateDraftField("cover", restored);
        setCoverRestoreStatus(
          "Portada de tienda restablecida. Guardá la entrada para conservar el cambio.",
        );
      } else {
        setCoverRestoreError(
          "No se encontró una portada de tienda en las páginas guardadas. Revisá el enlace o agregá otro.",
        );
      }
    } finally {
      setCoverRestoreBusy(false);
    }
  }
  const [storeConflicts, setStoreConflicts] = useState<{
    preview: StorePreview;
    replaceProviderCover: boolean;
    conflicts: StorePreviewConflict[];
  } | null>(null);
  // Ask before the store replaces filled-in values that differ.
  function loadStorePreview(
    preview: StorePreview,
    { replaceProviderCover = false }: { replaceProviderCover?: boolean } = {},
  ) {
    const conflicts = storePreviewConflicts(draftRef.current, preview, {
      replaceProviderCover,
    });
    if (conflicts.length)
      setStoreConflicts({ preview, replaceProviderCover, conflicts });
    else applyStorePreview(preview, { replaceProviderCover });
  }
  function applyStorePreview(
    preview: StorePreview,
    {
      replaceProviderCover = false,
      keep = new Set(),
    }: {
      replaceProviderCover?: boolean;
      keep?: ReadonlySet<StorePreviewConflictField>;
    } = {},
  ) {
    const quick = step === "choose";
    const keepRelease = keep.has("release");
    if (keep.has("cover")) replaceProviderCover = false;
    setDraft((current) => {
      const platforms = [
        ...new Set(
          [current.platforms, preview.fields.platforms ?? ""]
            .flatMap((value) => value.split(/[;,]/))
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ].join("; ");
      const currentIsValid = coverSchema.safeParse(current.cover).success;
      const currentProvider = coverSchema.safeParse({
        providerUrl: current.cover?.providerUrl,
        provider: current.cover?.provider,
      });
      const coverBase = mergeProviderCover(
        replaceProviderCover
          ? undefined
          : currentIsValid
            ? current.cover
            : currentProvider.success
              ? currentProvider.data
              : undefined,
        preview.cover,
      );
      const rawOverride = current.cover?.overrideUrl;
      const preserveOverride =
        rawOverride !== undefined &&
        (replaceProviderCover ||
          !coverImageUrlSchema.safeParse(rawOverride).success);
      const cover = preserveOverride
        ? { ...(coverBase ?? {}), overrideUrl: rawOverride }
        : coverBase;
      const next = {
        ...current,
        ...preview.fields,
        // A title that only differs in ™, symbols or case stays as typed.
        ...(keep.has("title") ||
        (current.title.trim() &&
          comparableTitle(current.title) ===
            comparableTitle(preview.fields.title))
          ? { title: current.title }
          : {}),
        ...(keepRelease ? { release: current.release, year: current.year } : {}),
        ...(cover ? { cover } : {}),
        platforms,
        pages: [
          ...new Set([
            ...(current.pages ?? []),
            preview.url,
            ...(preview.additionalPages ?? []),
          ]),
        ],
      };
      if (quick && recordRelease(next).kind === "unknown")
        next.release = unknownReleaseDate;
      if (!statusExplicitlyChosen.current && !next.id && !next.gameId)
        next.status = (quick ? storeEntryStatus : defaultNewEntryStatus)(
          next,
          new Date(),
          preview.quote.status === "upcoming",
        );
      return next;
    });
    setStorePreview(preview);
    setPageUrl("");
    setPageError("");
    setReleaseError("");
    setReleaseSaveError("");
    setActiveTab("main");
    setStep(quick ? "quick" : "editor");
    const releaseUpdate = upcomingReleaseUpdate(
      view,
      entry.status,
      preview.fields.release,
    );
    if (
      step === "search" &&
      entry.id &&
      releaseUpdate &&
      !keepRelease &&
      onReleaseFound
    ) {
      void onReleaseFound(releaseUpdate).then((saved) => {
        if (saved) {
          setDraft((current) => ({
            ...current,
            release: saved.release,
            year: saved.year,
            updated_at: saved.updated_at,
          }));
        } else {
          setReleaseSaveError("No se pudo guardar la fecha de Próximos.");
        }
      }).catch(() => {
        setReleaseSaveError("No se pudo guardar la fecha de Próximos.");
      });
    }
  }
  const [pageUrl, setPageUrl] = useState("");
  const [priceHistory, setPriceHistory] = useState<PriceHistory | null>(null);
  const tabSwipe = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const suppressSwipeClick = useRef(false);
  const [pageError, setPageError] = useState("");
  const [releaseError, setReleaseError] = useState("");
  const [releaseSaveError, setReleaseSaveError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(entry) ||
    !!pageUrl.trim() ||
    targetChanges.updates.length > 0 ||
    !!targetChanges.invalidOfferId;
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const unsaved = dirty || sessions.pending;
  useEffect(() => {
    onSessionDraftChange?.(sessions.pending);
    return () => onSessionDraftChange?.(false);
  }, [sessions.pending, onSessionDraftChange]);
  function requestClose() {
    if (busy || saving || inlineBlocked) return;
    if (unsaved) setConfirmDiscard(true);
    else onClose();
  }
  useEffect(() => {
    if (!backRequestRef) return;
    backRequestRef.current = requestClose;
    return () => {
      if (backRequestRef.current === requestClose) backRequestRef.current = null;
    };
  });
  useEffect(() => {
    if (!unsaved) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [unsaved]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const editorId = useId();
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const deleting = useRef(false);
  useEffect(() => {
    if (confirmDelete) cancelDelete.current?.focus();
    else if (wasConfirming.current)
      document.getElementById(editorId + "-options")?.focus();
    wasConfirming.current = confirmDelete;
  }, [confirmDelete, editorId]);
  async function deleteEntry() {
    if (busy || deleting.current) return;
    deleting.current = true;
    setDeleteError("");
    try {
      if (!(await onDelete())) setDeleteError(deleteEntryErrorMessage);
    } catch {
      setDeleteError(deleteEntryErrorMessage);
    } finally {
      deleting.current = false;
    }
  }
  const tabs = entryEditorTabs(embedded, !!entry.id);
  const bookRef = useRef<HTMLElement>(null);
  const pendingTurn = useRef<{ from: PageSnapshot; forward: boolean } | null>(null);
  const stopTurn = useRef<(() => void) | null>(null);
  function selectTab(id: string) {
    if (inlineBlocked || busy || saving || (embedded && dirty && id === "summary"))
      return;
    if (embedded && id !== activeTab && !reducedMotion()) {
      const from = snapshotPage(document.getElementById(editorId + "-panel-" + activeTab), bookRef.current);
      const order = tabs.map((tab) => tab.id);
      pendingTurn.current = from ? { from, forward: order.indexOf(id) > order.indexOf(activeTab) } : null;
    }
    setActiveTab(id);
  }
  useLayoutEffect(() => {
    const turn = pendingTurn.current;
    pendingTurn.current = null;
    const book = bookRef.current;
    const to = document.getElementById(editorId + "-panel-" + activeTab);
    if (!turn || !book || !to) return;
    stopTurn.current?.();
    stopTurn.current = playPageTurn({ book, from: turn.from, to, forward: turn.forward });
  }, [activeTab, editorId]);
  useEffect(() => () => stopTurn.current?.(), []);
  // The game page fills the screen below the top bar (and above the phone's bottom bar);
  // only the page's contents scroll inside it.
  useLayoutEffect(() => {
    const book = bookRef.current;
    if (!embedded || !book) return;
    const fit = () => {
      const top = book.getBoundingClientRect().top + window.scrollY;
      const nav = document.querySelector<HTMLElement>(".notebook-bottom-nav");
      const navHeight = nav && getComputedStyle(nav).position === "fixed" ? nav.getBoundingClientRect().height : 0;
      const gap = parseFloat(getComputedStyle(book).getPropertyValue("--book-gap")) || 16;
      let height = Math.max(320, window.innerHeight - top - navHeight - gap);
      book.style.setProperty("--book-height", height + "px");
      // Padding below the page (room for the phone's bottom bar) must not make the screen scroll.
      const extra = document.documentElement.scrollHeight - window.innerHeight;
      if (extra > 0 && height - extra >= 320) {
        height -= extra;
        book.style.setProperty("--book-height", height + "px");
      }
    };
    fit();
    window.addEventListener("resize", fit);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    // Anything above the page (the top bar, a notice that appears) can move it down.
    observer?.observe(document.body);
    return () => {
      window.removeEventListener("resize", fit);
      observer?.disconnect();
    };
  }, [embedded]);
  const activeIndex = tabs.findIndex((tab) => tab.id === activeTab);
  const previousTab = activeIndex > 0 ? tabs[activeIndex - 1] : undefined;
  const nextTab = activeIndex >= 0 ? tabs[activeIndex + 1] : undefined;
  const previousBlocked = !previousTab || inlineBlocked || busy || saving || (dirty && previousTab.id === "summary");
  const turnBlocked = inlineBlocked || busy || saving;
  const updateDraftField = (key: keyof JournalEntry, value: unknown) => {
    if (key === "status") {
      statusExplicitlyChosen.current = true;
      dateStatusBaseline.current = draft;
    }
    setDraft((current) => {
      const next = { ...current, [key]: value };
      if (key === "started" || key === "finished")
        next.period = periodAfterDateEdits(next, current);
      if (key === "release") {
        const parsed = parseRelease(String(value ?? ""));
        next.year = "year" in parsed ? parsed.year : null;
        if (!statusExplicitlyChosen.current && !next.id && !next.gameId)
          next.status = defaultNewEntryStatus(
            next,
            new Date(),
            storePreview?.quote.status === "upcoming",
          );
      }
      return next;
    });
  };
  // Keep the same Modal instance across dialog steps and confirmations.
  if (confirmDiscard)
    return renderDiscardEntryChangesDialog({
      unsaved: !sessions.pending
        ? "cambios"
        : dirty
          ? "cambios y una sesión"
          : "una sesión",
      onKeepEditing: () => setConfirmDiscard(false),
      onDiscard: onClose,
    });
  if (confirmDelete && entry.id)
    return renderDeleteEntryDialog({
      entry,
      dirty: unsaved,
      busy,
      error: deleteError,
      cancelButtonRef: cancelDelete,
      onCancel: () => setConfirmDelete(false),
      onConfirm: deleteEntry,
    });
  if (step === "quick" && storePreview)
    return renderEntryEditorDialog({
      editing: false,
      saving,
      optionsId: editorId + "-options",
      deleteDisabled: true,
      onClose: requestClose,
      onDeleteRequest: () => {},
      children: (
        <QuickAddForm
          draft={draft}
          preview={storePreview}
          online={online}
          saving={saving}
          disabled={busy || saving}
          releaseError={releaseError}
          actionError={actionError}
          onFieldChange={(key, value) => {
            // A date typed here must not swap the form that is being filled in.
            if (key === "release") statusExplicitlyChosen.current = true;
            setReleaseError("");
            updateDraftField(key, value);
          }}
          onSave={() => {
            const release = releaseSchema.safeParse(draft.release ?? "");
            if (!release.success) {
              setReleaseError(release.error.issues[0].message);
              updateDraftField("status", "upcoming");
              return;
            }
            void saveDraft(draft);
          }}
          onFull={() => setStep("editor")}
        />
      ),
    });
  if (step !== "editor" && step !== "quick")
    return (
      <>
        {renderEntryStartDialog({
          entryTitle: entry.title,
          onClose: requestClose,
          step,
          editing: !!entry.id,
          online,
          url: pageUrl,
          setUrl: setPageUrl,
          onManual: () => setStep("editor"),
          onLoaded: loadStorePreview,
          initialQuery: draft.title,
          initialStorePage,
          initialUrl:
            draft.pages?.find((url) => url.toLowerCase().includes("nintendo")) ??
            draft.pages?.[0],
        })}
        {storeConflicts && (
          <StoreConflictDialog
            store={storeConflicts.preview.store}
            conflicts={storeConflicts.conflicts}
            onCancel={() => setStoreConflicts(null)}
            onApply={(replace) => {
              const { preview, replaceProviderCover, conflicts } = storeConflicts;
              setStoreConflicts(null);
              applyStorePreview(preview, {
                replaceProviderCover,
                keep: new Set(
                  conflicts
                    .map((conflict) => conflict.field)
                    .filter((field) => !replace.has(field)),
                ),
              });
            }}
          />
        )}
      </>
    );
  const editorBody = (
    <EntryEditorForm
      editorId={editorId}
      tabs={tabs}
      embedded={embedded}
      summaryContent={summaryContent}
      inlineBlocked={inlineBlocked}
      saving={saving}
      actionError={actionError}
      targetError={targetError}
      rawPlayDates={{ started: draft.started, finished: draft.finished }}
      fields={{
        entry,
        draft: displayedDraft,
        online,
        dirty,
        busy,
        activeTab,
        updateDraftField,
        offers,
        targetDrafts,
        setTargetDraft,
        runAction,
        priceHistory,
        setPriceHistory,
        pageUrl,
        setPageUrl,
        pageError,
        setPageError,
        onSave: saveDraft,
        releaseError,
        setReleaseError,
      }}
      cover={{
        restoring: coverRestoreBusy,
        restoreError: coverRestoreError,
        restoreStatus: coverRestoreStatus,
        onRestore: () => void resetCover(),
      }}
      lookup={{
        storePreview,
        releaseSaveError,
        onLookupPage: () => setStep("page"),
        onLookupSearch: () => setStep("search"),
      }}
      sessions={sessions}
      onSelectTab={selectTab}
      onValidationTab={setActiveTab}
    />
  );
  if (embedded)
    return (
      <div
        className="game-page"
        onPointerDown={(event) => {
          suppressSwipeClick.current = false;
          if (event.pointerType !== "touch" || !event.isPrimary) { tabSwipe.current = null; return; }
          const target = event.target instanceof Element ? event.target : null;
          if (!target || target.closest("input, textarea, select, a, [contenteditable=true], .inline-editor, button:not(.inline-value), [role=button]")) { tabSwipe.current = null; return; }
          tabSwipe.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => {
          const gesture = tabSwipe.current;
          if (!gesture || gesture.pointerId !== event.pointerId) return;
          const dx = event.clientX - gesture.x;
          const dy = event.clientY - gesture.y;
          tabSwipe.current = null;
          if (Math.abs(dx) < 60 || Math.abs(dx) <= Math.abs(dy) * 1.5) return;
          suppressSwipeClick.current = true;
          const index = tabs.findIndex((tab) => tab.id === activeTab);
          const next = tabs[index + (dx < 0 ? 1 : -1)];
          if (!next) return;
          selectTab(next.id);
        }}
        onPointerCancel={() => { tabSwipe.current = null; }}
        onLostPointerCapture={() => { tabSwipe.current = null; }}
        onClickCapture={(event) => {
          if (!suppressSwipeClick.current || event.detail === 0) return;
          suppressSwipeClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {/* The page's header stays put above the sheet; only the sheet's contents scroll. */}
        <div className="game-page-bar">
          <div className="notebook-book-header">
            <button type="button" className="library-notebook-back" onClick={requestClose} disabled={busy || saving}>← Biblioteca</button>
            <div className="notebook-book-header-actions">
              <ScoringGuideButton />
              {entry.id && (
                <EntryActionsMenu
                  triggerId={editorId + "-options"}
                  busy={busy || saving || !online}
                  onDeleteRequest={() => {
                    setDeleteError("");
                    setConfirmDelete(true);
                  }}
                />
              )}
            </div>
          </div>
          <EditorTabList
            editorId={editorId}
            tabs={tabs}
            activeTab={activeTab}
            embedded
            dirty={dirty}
            blocked={inlineBlocked || busy || saving || coverRestoreBusy}
            onSelectTab={selectTab}
          />
        </div>
        <section ref={bookRef} className="notebook-book-editor is-fitted" aria-label="Datos del juego">
          {editorBody}
          {previousTab && (
            <button
              type="button"
              className="page-corner page-corner-previous"
              aria-label={"Volver a la página anterior: " + previousTab.label}
              title={"Página anterior: " + previousTab.label}
              disabled={previousBlocked}
              onClick={() => selectTab(previousTab.id)}
            />
          )}
          {nextTab && (
            <button
              type="button"
              className="page-corner page-corner-next"
              aria-label={"Pasar a la página siguiente: " + nextTab.label}
              title={"Página siguiente: " + nextTab.label}
              disabled={turnBlocked}
              onClick={() => selectTab(nextTab.id)}
            />
          )}
        </section>
      </div>
    );
  return renderEntryEditorDialog({
    editing: !!entry.id,
    saving,
    optionsId: editorId + "-options",
    deleteDisabled: busy || !online,
    onClose: requestClose,
    onDeleteRequest: () => {
      setDeleteError("");
      setConfirmDelete(true);
    },
    children: editorBody,
  });
}
