import type { ComponentProps, ReactNode } from "react";
import { Gamepad2, SlidersHorizontal } from "lucide-react";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { EntryEditor } from "@/features/entries/entry-editor";
import { JournalCollectionPanel } from "@/features/journal/journal-collection-panel";
import { ScoreComparisonContext } from "@/features/journal/inline/inline-context";
import { GameSimilarReviews } from "./similar-reviews-list";

export { NotebookLibraryToolbar as LibraryScreenHeader } from "./games/notebook-library-toolbar";

type DetailProps = Omit<
  ComponentProps<typeof EntryEditor>,
  "view" | "embedded" | "summaryContent" | "onReleaseFound"
> & { revision: string };

export function LibraryScreen({
  collection,
  records,
  onOpenGame,
  detailEntryId,
  detail,
  nowPlaying,
  onSetNowPlaying,
  onPersonalizeNowPlaying,
}: {
  collection: Omit<ComponentProps<typeof JournalCollectionPanel>, "view">;
  /** The whole journal, without the filters of the list. */
  records: JournalEntry[];
  onOpenGame: (entry: JournalEntry) => void;
  detailEntryId: string;
  detail?: DetailProps;
  nowPlaying?: boolean;
  onSetNowPlaying?: () => void;
  onPersonalizeNowPlaying?: (trigger: HTMLButtonElement) => void;
}) {
  function renderDetail(summaryContent: ReactNode) {
    if (!detail) return summaryContent;
    const { revision, ...editorProps } = detail;
    return (
      <EntryEditor
        {...editorProps}
        key={`${editorProps.entry.id}-${revision}`}
        view="library"
        embedded
        summaryContent={
          <>
            {onSetNowPlaying && (
              <div className="library-use-theme">
                <button
                  type="button"
                  aria-pressed={nowPlaying}
                  onClick={onSetNowPlaying}
                >
                  <Gamepad2 size={17} aria-hidden="true" />
                  Mostrar como «Jugando ahora»
                </button>
                {onPersonalizeNowPlaying && (
                  <button
                    type="button"
                    className="library-personalize-now-playing"
                    aria-haspopup="dialog"
                    onClick={(event) => onPersonalizeNowPlaying(event.currentTarget)}
                  >
                    <SlidersHorizontal size={17} aria-hidden="true" />
                    Personalizar Jugando ahora
                  </button>
                )}
              </div>
            )}
            {summaryContent}
          </>
        }
        onReleaseFound={async () => null}
      />
    );
  }

  return (
    <ScoreComparisonContext.Provider value={detailEntryId ? null : records}>
      <JournalCollectionPanel
        {...collection}
        view="library"
        tableProps={{
          ...collection.tableProps,
          detailEntryId,
          detailEntry: detail?.entry,
          detailEditor: renderDetail,
          detailSimilarReviews: detail && (
            <GameSimilarReviews
              key={detail.entry.id}
              entry={detail.entry}
              records={records}
              onOpen={onOpenGame}
            />
          ),
        }}
      />
    </ScoreComparisonContext.Provider>
  );
}
