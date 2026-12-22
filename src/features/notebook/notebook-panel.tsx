"use client";

import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { notebookSchema } from "./notebook";
import { BookOpen } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { SidePanel, sidePanelQuery } from "@/components/ui/side-panel";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUnsavedWork } from "@/hooks/use-unsaved-work";
import { normalizedTitle } from "@/lib/journal/duplicates";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { NotebookForm, notebookFormMessages } from "./notebook-form";
import { joinNotes, linesAddedElsewhere } from "./join-notes";
import { notebookGameMessages } from "./notebook-game-notes";
import { readNoteLines } from "./note-lines";
import {
  createStoreMatchChecker,
  type StoreMatches,
} from "./store-matches";
import { storeSearchSchema } from "@/features/stores/store-search-contract";
import type { StoreSearchResult } from "@/features/stores/store-search";

export function Notebook({
  records,
  searchDisabled,
  onSearchGame,
  onAddFromStore,
  onSaveReminder,
}: {
  records: JournalEntry[];
  searchDisabled: boolean;
  onSearchGame: (title: string) => void;
  /** Opens the quick add form with a store page that has the noted name. */
  onAddFromStore: (title: string, result: StoreSearchResult) => void;
  /** Rejects when the saved reminder is no longer `previous`. */
  onSaveReminder: (id: string, reminder: string, previous: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const beside = useMediaQuery(sidePanelQuery);
  const trigger = useRef<HTMLButtonElement>(null);
  const [content, setContent] = useState("");
  // The saved text that `content` started from.
  const [base, setBase] = useState("");
  // The text saved from another place, after a save was refused for it.
  const [savedElsewhere, setSavedElsewhere] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<"notebook" | "game" | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [gameId, setGameId] = useState("");
  // Unsaved reminders by game, with the saved text each one started from.
  const [gameDrafts, setGameDrafts] = useState<
    Record<string, { text: string; base: string }>
  >({});
  const draft = useRef(false);
  const loadInFlight = useRef(false);
  const saveInFlight = useRef(false);
  const playing = records.filter(
    (record) => record.status === "playing" && record.id && record.updated_at,
  );
  const game = playing.find((record) => record.id === gameId);
  const savedReminder = game?.reminder ?? "";
  const gameDraft = gameDrafts[gameId];
  const gameText = gameDraft?.text ?? savedReminder;
  const changedElsewhere =
    !!gameDraft && gameDraft.base !== savedReminder && gameDraft.text !== savedReminder;
  const journalTitles = useMemo(
    () => new Set(records.map((record) => normalizedTitle(record.title))),
    [records],
  );
  useUnsavedWork(
    "notebook",
    content !== base ||
      // Only the games that can be chosen here: the draft of any other is out of reach.
      playing.some(({ id, reminder }) => {
        const draft = gameDrafts[id!];
        return !!draft && draft.text !== (reminder ?? "");
      }),
  );
  const lines = useMemo(
    () => readNoteLines(content, journalTitles),
    [content, journalTitles],
  );
  const disabled = loading || saving !== null || loadError || !loaded;
  const [storeMatches, setStoreMatches] = useState<
    ReadonlyMap<string, StoreMatches>
  >(new Map());
  const [storeChecker] = useState(() =>
    createStoreMatchChecker(
      (store, title, signal) =>
        apiRequest(
          `/api/store-search?store=${store}&q=${encodeURIComponent(title)}`,
          "GET",
          undefined,
          storeSearchSchema,
          AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        ).then((response) => response.results),
      setStoreMatches,
    ),
  );
  useEffect(() => () => storeChecker.stop(), [storeChecker]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  // Each time the notebook opens, its lines not in the journal are looked up
  // in the stores. Lines written while it is open wait for the next opening.
  useEffect(() => {
    if (!open || !loaded || searchDisabled) return;
    void storeChecker.check(
      linesRef.current
        .filter((line) => line.title && !line.inJournal)
        .map((line) => line.title),
    );
  }, [open, loaded, searchDisabled, storeChecker]);

  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(""), 1800);
    return () => window.clearTimeout(timeout);
  }, [saved]);

  /** Shows a saved text as the current one, with nothing left to save. */
  function showSaved(text: string) {
    setContent(text);
    setBase(text);
    setSavedElsewhere(null);
    draft.current = false;
  }

  async function load() {
    if (draft.current || loadInFlight.current) return;
    loadInFlight.current = true;
    setLoading(true);
    setLoadError(false);
    setError("");
    setSaved("");
    try {
      const result = await apiRequest(
        "/api/notebook",
        "GET",
        undefined,
        notebookSchema,
      );
      showSaved(result.content);
      setLoaded(true);
    } catch (failure) {
      setLoadError(true);
      setError(
        failure instanceof Error
          ? failure.message
          : notebookFormMessages.loadError,
      );
    } finally {
      loadInFlight.current = false;
      setLoading(false);
    }
  }

  function openNotebook() {
    setOpen(true);
    if (!draft.current) void load();
  }

  function closeNotebook() {
    if (saving !== null) return;
    setOpen(false);
    if (!beside) return;
    // The page cannot take the focus while a dialog is open over it.
    const dialog = document.querySelector<HTMLElement>(".modal-content[role=dialog]");
    (dialog ?? trigger.current)?.focus();
  }

  async function save(text: string, previous: string) {
    if (saveInFlight.current || !loaded || loadError) return;
    saveInFlight.current = true;
    setSaving("notebook");
    setSaved("");
    setError("");
    try {
      const result = await apiRequest(
        "/api/notebook",
        "PUT",
        { content: text, previous },
        notebookSchema,
      );
      showSaved(result.content);
      setSaved(notebookFormMessages.saved);
    } catch (failure) {
      const elsewhere =
        failure instanceof ApiRequestError && failure.status === 409
          ? notebookSchema.safeParse(failure.details)
          : null;
      if (elsewhere?.success) {
        setSavedElsewhere(elsewhere.data.content);
        return;
      }
      setError(
        failure instanceof Error
          ? failure.message
          : notebookFormMessages.saveError,
      );
    } finally {
      saveInFlight.current = false;
      setSaving(null);
    }
  }

  /** Saves over the text from another place, once the person has seen it. */
  function saveOver(seen: string, text: string) {
    draft.current = true;
    setContent(text);
    setBase(seen);
    setSavedElsewhere(null);
    void save(text, seen);
  }

  function editReminder(text: string) {
    setGameDrafts((drafts) => ({
      ...drafts,
      [gameId]: { text, base: drafts[gameId]?.base ?? savedReminder },
    }));
    setError("");
    setSaved("");
  }

  function dropGameDraft(id: string) {
    setGameDrafts((drafts) =>
      Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== id)),
    );
  }

  async function saveReminder() {
    if (saveInFlight.current || disabled || !game?.id || !gameDraft) return;
    saveInFlight.current = true;
    setSaving("game");
    setSaved("");
    setError("");
    try {
      await onSaveReminder(game.id, gameDraft.text, gameDraft.base);
      dropGameDraft(game.id);
      setSaved(notebookGameMessages.saved(game.title));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : notebookGameMessages.saveError,
      );
    } finally {
      saveInFlight.current = false;
      setSaving(null);
    }
  }

  const addedElsewhere =
    savedElsewhere === null ? [] : linesAddedElsewhere(savedElsewhere, content, base);

  const form = (
    <NotebookForm
      notes={{
        content,
        lines,
        storeMatches,
        searchDisabled,
        onSearchGame,
        onAddFromStore,
        onContentChange: (value) => {
          draft.current = true;
          setContent(value);
          setError("");
          setSaved("");
        },
      }}
      changedElsewhere={
        savedElsewhere === null
          ? null
          : {
              saved: savedElsewhere,
              onJoin: addedElsewhere.length
                ? () => saveOver(savedElsewhere, joinNotes(content, addedElsewhere))
                : undefined,
              onUseSaved: () => {
                showSaved(savedElsewhere);
                setError("");
              },
              onKeepMine: () => saveOver(savedElsewhere, content),
            }
      }
      disabled={disabled}
      saving={saving === "notebook"}
      loadError={loadError}
      error={error}
      saved={saved}
      onRetry={() => void load()}
      onSave={() => void save(content, base)}
      game={{
        games: playing,
        selectedId: game?.id ?? "",
        text: gameText,
        changedElsewhere: changedElsewhere ? savedReminder : null,
        canSave: !!gameDraft && gameDraft.text !== savedReminder && !changedElsewhere,
        canInsert: !!content.trim(),
        saving: saving === "game",
        onSelect: (id) => {
          setGameId(id);
          setError("");
          setSaved("");
        },
        onTextChange: editReminder,
        onInsertNotes: () =>
          editReminder(gameText ? `${gameText}\n\n${content}` : content),
        onUseSaved: () => {
          dropGameDraft(gameId);
          setError("");
        },
        onKeepMine: () => {
          setGameDrafts((drafts) => ({
            ...drafts,
            [gameId]: { text: gameText, base: savedReminder },
          }));
          setError("");
        },
        onSave: () => void saveReminder(),
      }}
    />
  );

  return (
    <>
      <button
        ref={trigger}
        className="notification-count notebook-trigger"
        aria-label="Abrir cuaderno"
        aria-expanded={open}
        title="Cuaderno"
        onClick={open ? closeNotebook : openNotebook}
      >
        <BookOpen size={17} aria-hidden="true" />
      </button>
      {beside ? (
        open && (
          <SidePanel
            title="Cuaderno"
            onClose={closeNotebook}
            closeDisabled={saving !== null}
          >
            {form}
          </SidePanel>
        )
      ) : (
        <Modal
          open={open}
          onClose={closeNotebook}
          title="Cuaderno"
          closeDisabled={saving !== null}
        >
          {form}
        </Modal>
      )}
    </>
  );
}
