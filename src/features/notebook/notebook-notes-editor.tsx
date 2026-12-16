import { useState } from "react";
import { Check, Plus, Search } from "lucide-react";
import { normalizedTitle } from "@/lib/journal/duplicates";
import type { StoreSearchResult } from "@/features/stores/store-search";
import type { NoteLine } from "./note-lines";
import { stores, type StoreMatches } from "./store-matches";

const storeNames = { steam: "Steam", nintendo: "Nintendo" } as const;

/**
 * The textarea grows with the notes and the container scrolls. Each line is
 * repeated, invisible, over the textarea so its button stays beside it even
 * when the text wraps.
 */
export function NotebookNotesEditor({
  content,
  lines,
  storeMatches,
  disabled,
  searchDisabled,
  onContentChange,
  onSearchGame,
  onAddFromStore,
}: {
  content: string;
  lines: NoteLine[];
  storeMatches: ReadonlyMap<string, StoreMatches>;
  disabled: boolean;
  searchDisabled: boolean;
  onContentChange: (value: string) => void;
  onSearchGame: (title: string) => void;
  onAddFromStore: (title: string, result: StoreSearchResult) => void;
}) {
  const [currentLine, setCurrentLine] = useState(0);
  return (
    <div className="notebook-page">
      <div className="notebook-page-lines">
        <textarea
          id="notebook-notes"
          aria-label="Notas"
          placeholder="Anotá un juego por línea"
          maxLength={100000}
          value={content}
          disabled={disabled}
          onChange={(event) => onContentChange(event.target.value)}
          onSelect={(event) => {
            const { value, selectionStart } = event.currentTarget;
            setCurrentLine(value.slice(0, selectionStart).split("\n").length - 1);
          }}
        />
        <div className="notebook-line-actions">
          {lines.map((line, index) => (
            <div key={index}>
              <span aria-hidden="true">{line.text || "​"}</span>
              {line.inJournal ? (
                <span className="notebook-line-known" title="En tu diario">
                  <Check size={16} aria-hidden="true" />
                  <span>En tu diario</span>
                </span>
              ) : line.title ? (
                <StoreActions
                  title={line.title}
                  matches={storeMatches.get(normalizedTitle(line.title))}
                  // Tab reaches only the buttons of the line being written.
                  tabIndex={index === currentLine ? 0 : -1}
                  disabled={disabled || searchDisabled}
                  onSearchGame={onSearchGame}
                  onAddFromStore={onAddFromStore}
                />
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StoreActions({
  title,
  matches,
  tabIndex,
  disabled,
  onSearchGame,
  onAddFromStore,
}: {
  title: string;
  matches?: StoreMatches;
  tabIndex: number;
  disabled: boolean;
  onSearchGame: (title: string) => void;
  onAddFromStore: (title: string, result: StoreSearchResult) => void;
}) {
  const found = stores.flatMap((store) => matches?.[store] ?? []);
  if (!found.length)
    return (
      <button
        type="button"
        tabIndex={tabIndex}
        aria-label={`Buscar «${title}» en Steam o Nintendo`}
        title={`Buscar «${title}» en Steam o Nintendo`}
        disabled={disabled}
        onClick={() => onSearchGame(title)}
      >
        <Search size={16} aria-hidden="true" />
      </button>
    );
  const both = found.length > 1;
  const single = found[0];
  const compactLabel = both
    ? `Ya está en Steam y Nintendo: buscar «${title}»`
    : `Ya está en ${storeNames[single.store]}: agregar «${title}»`;
  // A long line leaves little room beside it: first "Ya está en" goes, then
  // one button takes the place of the labels; for two stores it opens the
  // store search.
  return (
    <span className={`notebook-line-stores${both ? " both" : ""}`}>
      <span className="notebook-line-stores-full">
        {both && (
          <span className="notebook-line-stores-prefix" aria-hidden="true">
            Ya está en
          </span>
        )}
        {found.map((result) => {
          const label = `Ya está en ${storeNames[result.store]}`;
          return (
            <button
              key={result.store}
              type="button"
              tabIndex={tabIndex}
              aria-label={`${label}: agregar «${title}»`}
              title={`Agregar «${result.title}» desde ${storeNames[result.store]}`}
              disabled={disabled}
              onClick={() => onAddFromStore(title, result)}
            >
              <Plus size={14} aria-hidden="true" />
              {!both && (
                <span className="notebook-line-stores-prefix">Ya está en </span>
              )}
              <span>{storeNames[result.store]}</span>
            </button>
          );
        })}
      </span>
      <button
        type="button"
        className="notebook-line-stores-compact"
        tabIndex={tabIndex}
        aria-label={compactLabel}
        title={compactLabel}
        disabled={disabled}
        onClick={() =>
          both ? onSearchGame(title) : onAddFromStore(title, single)
        }
      >
        <Plus size={16} aria-hidden="true" />
      </button>
    </span>
  );
}
