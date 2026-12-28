import { useSyncExternalStore } from "react";

export type SettingsModuleId =
  | "appearance"
  | "notifications"
  | "friends"
  | "backups"
  | "drive"
  | "data-checks"
  | "trash"
  | "data"
  | "steam-hours"
  | "scoring-guide"
  | "invites"
  | "news";

const storageKey = "journal-settings-open";
const listeners = new Set<() => void>();
/** The open modules as saved, separated by commas. Read once, then kept in step with storage. */
let current: string | null = null;

function read() {
  if (current === null) {
    try {
      current = localStorage.getItem(storageKey) ?? "";
    } catch {
      current = "";
    }
  }
  return current;
}

/** Opens or minimizes a module of Configuración, and remembers it on this device. */
export function setSettingsModuleOpen(id: SettingsModuleId, open: boolean) {
  const others = read().split(",").filter((item) => item && item !== id);
  current = (open ? [...others, id] : others).join(",");
  try {
    localStorage.setItem(storageKey, current);
  } catch {}
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettingsModuleOpen(id: SettingsModuleId) {
  return useSyncExternalStore(subscribe, read, () => "").split(",").includes(id);
}
