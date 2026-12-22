import { useEffect, useLayoutEffect, useRef } from "react";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { useJournalLocation } from "@/features/journal/use-journal-location";

/** Moves the focus to the game that was open, or to the list's title without it. */
function focusInList(entryId: string, keepsPosition: boolean) {
  const row = Array.from(document.querySelectorAll<HTMLElement>("[data-entry-id]"))
    .find((node) => node.dataset.entryId === entryId && node.getClientRects().length > 0);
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
}

/**
 * The page of one game in Biblioteca. A game opens from its top, and closing it
 * returns to the same place in the list. None of this asks about unsaved work:
 * the callers do.
 */
export function useGamePage({
  location,
  getRecord,
  recordsKnown,
  onMissing,
}: {
  location: Pick<
    ReturnType<typeof useJournalLocation>,
    "view" | "librarySection" | "detailEntry" | "setDetailEntry" | "setLibrarySection"
  >;
  getRecord: (id: string) => JournalEntry | undefined;
  /** The list is complete and up to date, so a game that is not there is gone. */
  recordsKnown: boolean;
  onMissing: () => void;
}) {
  const { view, librarySection, detailEntry: id, setDetailEntry, setLibrarySection } = location;
  const entry = view === "library" && id ? getRecord(id) : undefined;
  const listPosition = useRef<number | null>(null);
  const returnToList = useRef(false);
  useLayoutEffect(() => {
    if (id) {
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
  }, [id]);
  /** Closes the page and puts the list back where it was. */
  function backToList() {
    returnToList.current = true;
    setDetailEntry("");
  }
  const missing = !!id && !entry && recordsKnown;
  useEffect(() => {
    if (!missing) return;
    returnToList.current = true;
    setDetailEntry("");
    onMissing();
  }, [missing, setDetailEntry, onMissing]);
  return {
    id,
    entry,
    open(id: string) {
      const inList = view === "library" && librarySection === "games";
      if (!location.detailEntry) listPosition.current = inList ? window.scrollY : null;
      if (!inList) setLibrarySection("games");
      setDetailEntry(id);
    },
    backToList,
    /** The same, for the person who closes it: the focus goes back too. */
    close() {
      const keepsPosition = listPosition.current !== null;
      backToList();
      requestAnimationFrame(() => focusInList(id, keepsPosition));
    },
  };
}
