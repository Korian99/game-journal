"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { sidePanelOpen } from "./side-panel";

let pageBlocks = 0;
function blockPage() {
  const page = document.querySelector<HTMLElement>(".notebook-app");
  pageBlocks++;
  if (page) page.inert = true;
  return () => {
    pageBlocks--;
    if (page && !pageBlocks) page.inert = false;
  };
}

export function Modal({
  open,
  onClose,
  title,
  children,
  headerActions,
  headerStatus,
  onOpenAutoFocus,
  closeDisabled = false,
  onEscapeKeyDown,
  onCloseAutoFocus,
  variant = "modal",
}: {
  variant?: "modal" | "drawer" | "sheet";
  onOpenAutoFocus?: (event: Event) => void;
  closeDisabled?: boolean;
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  headerActions?: React.ReactNode;
  headerStatus?: React.ReactNode;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  // Beside an open side panel, a dialog blocks the page but not the panel.
  // Decided on opening: changing it later would remount the dialog's content.
  const [wasOpen, setWasOpen] = useState(open);
  const [beside, setBeside] = useState(() => open && sidePanelOpen());
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setBeside(sidePanelOpen());
  }
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open && beside) return blockPage();
  }, [open, beside]);
  return (
    <Dialog.Root
      open={open}
      modal={!beside}
      onOpenChange={(v) => !v && onClose()}
    >
      <Dialog.Portal>
        {beside ? (
          <div ref={overlay} className="modal-overlay" />
        ) : (
          <Dialog.Overlay className="modal-overlay" />
        )}
        <Dialog.Content
          className={
            "modal-content" +
            (variant === "drawer"
              ? " drawer-content"
              : variant === "sheet"
                ? " sheet-content"
                : "")
          }
          aria-describedby={undefined}
          onOpenAutoFocus={onOpenAutoFocus}
          onEscapeKeyDown={(event) => {
            if (document.activeElement?.closest(".side-panel"))
              event.preventDefault();
            else onEscapeKeyDown?.(event);
          }}
          onInteractOutside={(event) => {
            if (beside && event.target !== overlay.current)
              event.preventDefault();
          }}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <div className="modal-header">
            <div className="modal-heading">
              <Dialog.Title>{title}</Dialog.Title>
              {headerStatus}
            </div>

            <div className="modal-header-controls">
              {headerActions}
              <Dialog.Close
                className="icon-button"
                aria-label="Cerrar"
                disabled={closeDisabled}
              >
                <X size={20} />
              </Dialog.Close>
            </div>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
