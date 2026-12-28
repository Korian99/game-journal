"use client";
import { useId, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  setSettingsModuleOpen,
  useSettingsModuleOpen,
  type SettingsModuleId,
} from "./open-settings-modules";
import { useKeptScroll } from "./use-kept-scroll";
import "./settings-module.css";

/** A part of Configuración that can be minimized. When it is long, it scrolls inside itself. */
export function SettingsModule({
  id,
  title,
  className = "",
  note,
  actions,
  children,
}: {
  id: SettingsModuleId;
  title: string;
  className?: string;
  /** Says, while minimized, that something inside needs the reader. */
  note?: string;
  /** Controls beside the title, shown while open. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const open = useSettingsModuleOpen(id);
  const bodyId = useId();
  const scroll = useKeptScroll(id, open);
  return (
    <article className={"panel settings-module " + className}>
      <header className="settings-module-header">
        <h2>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setSettingsModuleOpen(id, !open)}
          >
            {title}
          </button>
        </h2>
        {open ? actions : note && <span className="settings-module-note">{note}</span>}
        <span className="settings-module-chevron" aria-hidden="true">
          <ChevronDown size={18} />
        </span>
      </header>
      {/* Stays mounted while minimized, so nothing typed inside is lost. */}
      <div id={bodyId} className="settings-module-body" hidden={!open} {...scroll}>
        <div>{children}</div>
      </div>
    </article>
  );
}
