"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OnChangeFn, SortingState } from "@tanstack/react-table";
import {
  defaultJournalLocation,
  readJournalLocation,
  writeJournalLocation,
  type JournalLocation,
  type DiscountFilter,
  type ReviewFilter,
  type WishlistAccessFilter,
  type JournalView,
} from "@/features/journal/journal-location";

/** Whether going from one location to the other closes what is on the screen. */
function changesScreen(from: JournalLocation, to: JournalLocation) {
  return (
    from.view !== to.view ||
    from.librarySection !== to.librarySection ||
    from.detailEntry !== to.detailEntry
  );
}

/**
 * `canLeave` is asked before a change of screen, whatever starts it: the menu,
 * a notification, a search result or the browser's Back button. Only
 * `setDetailEntry` skips it, because its callers have already asked.
 */
export function useJournalLocation(
  initialLocation: JournalLocation | undefined,
  canLeave: () => boolean,
) {
  const [state, setState] = useState(
    () => initialLocation ?? defaultJournalLocation(),
  );
  const current = useRef(state);
  const remembered = useRef(
    new Map<JournalView, JournalLocation>([[state.view, state]]),
  );
  const commit = useCallback(
    (next: JournalLocation, mode: "push" | "replace" = "push") => {
      const search = writeJournalLocation(next, window.location.search);
      const url =
        window.location.pathname + "?" + search + window.location.hash;
      if (
        url !==
        window.location.pathname + window.location.search + window.location.hash
      ) {
        if (mode === "push") window.history.pushState(null, "", url);
        else window.history.replaceState(null, "", url);
      }
      current.current = next;
      remembered.current.set(next.view, next);
      setState(next);
    },
    [],
  );
  /** Changes the screen, or returns false when it has to stay. */
  const go = useCallback(
    (next: JournalLocation) => {
      if (changesScreen(current.current, next) && !canLeave()) return false;
      commit(next);
      return true;
    },
    [commit, canLeave],
  );
  useEffect(() => {
    const restore = (event?: PopStateEvent) => {
      const next = readJournalLocation(window.location.search);
      if (event && changesScreen(current.current, next) && !canLeave()) {
        const search = writeJournalLocation(current.current, window.location.search);
        window.history.pushState(null, "", window.location.pathname + "?" + search + window.location.hash);
        return;
      }
      commit(next, "replace");
    };
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [commit, canLeave]);
  const update = useCallback(
    (patch: Partial<JournalLocation>, mode: "push" | "replace" = "push") => {
      commit({ ...current.current, ...patch }, mode);
    },
    [commit],
  );
  const setSort: OnChangeFn<SortingState> = useCallback(
    (updater) => {
      update({
        sort:
          typeof updater === "function"
            ? updater(current.current.sort)
            : updater,
      });
    },
    [update],
  );
  const setDetailEntry = useCallback((detailEntry: string) => update({ detailEntry }, "replace"), [update]);
  const setView = useCallback(
    (view: JournalView) =>
      go({
        ...(remembered.current.get(view) ?? defaultJournalLocation(view)),
        focusedEntry: "",
        detailEntry: "",
        notificationId: "",
      }),
    [go],
  );
  const revealEntry = useCallback(
    (view: JournalView, entryId: string) => {
      const destination =
        remembered.current.get(view) ?? defaultJournalLocation(view);
      return go({
        ...destination,
        librarySection: "games",
        query: "",
        status: "",
        discount: "",
        access: "",
        review: "",
        platform: "",
        scale: "",
        year: "",
        focusedEntry: entryId,
        detailEntry: "",
        notificationId: "",
        notificationOpen: false,
      });
    },
    [go],
  );
  const setLibrarySection = useCallback(
    (librarySection: JournalLocation["librarySection"]) => {
      const destination =
        current.current.view === "library"
          ? current.current
          : (remembered.current.get("library") ??
            defaultJournalLocation("library"));
      return go({
        ...destination,
        view: "library",
        librarySection,
        detailEntry: "",
        focusedEntry: "",
        notificationId: "",
      });
    },
    [go],
  );
  const deferNotification = useCallback(
    (notificationId: string) =>
      update({ notificationId, notificationOpen: false, focusedEntry: "" }),
    [update],
  );
  const clearNotificationTarget = useCallback(
    () => update({ notificationId: "" }, "replace"),
    [update],
  );
  const closeNotifications = useCallback(
    () => update({ notificationId: "", notificationOpen: false }),
    [update],
  );
  return {
    ...state,
    closeNotifications,
    revealEntry,
    deferNotification,
    clearNotificationTarget,
    setView,
    setLibrarySection,
    setDetailEntry,
    setSort,
    setQuery: (query: string) => update({ query }, "replace"),
    setStatus: (status: string) => update({ status }),
    setDiscount: (discount: DiscountFilter) => update({ discount }),
    setAccess: (access: WishlistAccessFilter) => update({ access }),
    setReview: (review: ReviewFilter) => update({ review }),
    setPlatform: (platform: string) => update({ platform }),
    setScale: (scale: JournalLocation["scale"]) => update({ scale }),
    setYear: (year: string) => update({ year }),
    setSuggestionProfile: (
      suggestionProfile: JournalLocation["suggestionProfile"],
    ) => update({ suggestionProfile }),
    setSuggestionHours: (suggestionHours: string) =>
      update({ suggestionHours }, "replace"),
    setSuggestionUnknownEstimates: (suggestionUnknownEstimates: boolean) =>
      update({ suggestionUnknownEstimates }),
    resetSuggestions: () =>
      update({
        platform: "",
        suggestionHours: "",
        estimateTarget: "story",
        suggestionUnknownEstimates: false,
      }),
    setCheckCategory: (checkCategory: JournalLocation["checkCategory"]) =>
      update({ checkCategory }),
    setCheckKind: (checkKind: JournalLocation["checkKind"]) =>
      update({ checkKind }),
    setCheckHidden: (checkHidden: boolean) => update({ checkHidden }),
    setCompareYear: (compareYear: string) => update({ compareYear }),
    setEstimateTarget: (estimateTarget: JournalLocation["estimateTarget"]) =>
      update({ estimateTarget }),
    setNotificationOpen: (notificationOpen: boolean) =>
      update({ notificationOpen }),
    setNotificationRead: (
      notificationRead: JournalLocation["notificationRead"],
    ) => update({ notificationRead }),
    setNotificationKind: (
      notificationKind: JournalLocation["notificationKind"],
    ) => update({ notificationKind }),
  };
}
