"use client";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export const sidePanelQuery = "(min-width: 1100px)";

/** Whether a dialog opened now has to share the screen with the panel. */
export const sidePanelOpen = () =>
  typeof document !== "undefined" &&
  !!document.querySelector(".side-panel") &&
  window.matchMedia(sidePanelQuery).matches;

/** Sits beside the page, which stays usable while the panel is open. */
export function SidePanel({
  title,
  closeDisabled = false,
  onClose,
  children,
}: {
  title: string;
  closeDisabled?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), []);
  return createPortal(
    <aside
      ref={panel}
      tabIndex={-1}
      className="modal-content drawer-content side-panel"
      aria-labelledby={heading}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !closeDisabled) onClose();
      }}
    >
      <div className="modal-header">
        <h2 id={heading}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Cerrar"
          disabled={closeDisabled}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </aside>,
    document.body,
  );
}
