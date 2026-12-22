"use client";
import { useEffect, useSyncExternalStore } from "react";
import { unsavedWork, type UnsavedWork } from "@/lib/unsaved-work";

/** Declares unsaved work while `unsaved` is true. Closing the page then asks first. */
export function useUnsavedWork(work: UnsavedWork, unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const release = unsavedWork.declare(work);
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      release();
      window.removeEventListener("beforeunload", ask);
    };
  }, [work, unsaved]);
}

/** Whether that work is unsaved right now, for screens that show it. */
export function useIsUnsaved(work: UnsavedWork) {
  return useSyncExternalStore(
    unsavedWork.subscribe,
    () => unsavedWork.has(work),
    () => false,
  );
}
