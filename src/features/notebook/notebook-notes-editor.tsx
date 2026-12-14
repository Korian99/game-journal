import { useState } from "react";
import { Check, Search } from "lucide-react";
import type { NoteLine } from "./note-lines";

/**
 * The textarea grows with the notes and the container scrolls. Each line is
 * repeated, invisible, over the textarea so its button stays beside it even
 * when the text wraps.
 */
export function NotebookNotesEditor({
  content,
  lines,
  disabled,
  searchDisabled,
  onContentChange,
  onSearchGame,
}: {
  content: string;
  lines: NoteLine[];
  disabled: boolean;
  searchDisabled: boolean;
  onContentChange: (value: string) => void;
  onSearchGame: (title: string) => void;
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
              ) : (
                line.title && (
                  <button
                    type="button"
                    // Tab reaches only the button of the line being written.
                    tabIndex={index === currentLine ? 0 : -1}
                    aria-label={`Buscar «${line.title}» en Steam o Nintendo`}
                    title={`Buscar «${line.title}» en Steam o Nintendo`}
                    disabled={disabled || searchDisabled}
                    onClick={() => onSearchGame(line.title)}
                  >
                    <Search size={16} aria-hidden="true" />
                  </button>
                )
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
