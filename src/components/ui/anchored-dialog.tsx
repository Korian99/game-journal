"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

export type Anchor = { top: number; left: number };

/** A small dialog that hangs from a control. The page stays visible and usable. */
export function AnchoredDialog({
  title,
  subtitle,
  anchor,
  closeDisabled,
  onClose,
  onLeave,
  onCloseAutoFocus,
  children,
}: {
  title: string;
  subtitle: string;
  anchor: Anchor;
  closeDisabled: boolean;
  onClose: () => void;
  /** A click or the focus went to another part of the page. */
  onLeave: (target: EventTarget | null) => void;
  onCloseAutoFocus: (event: Event) => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open modal={false} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          className="anchored-dialog"
          style={{
            top: anchor.top,
            left: `max(12px, min(${anchor.left}px, calc(100vw - var(--side-panel-width, 0px) - 392px)))`,
          }}
          aria-describedby={undefined}
          onInteractOutside={(event) => {
            event.preventDefault();
            onLeave(event.target);
          }}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <div className="modal-header">
            <div className="modal-heading">
              <Dialog.Title>{title}</Dialog.Title>
              <p>{subtitle}</p>
            </div>
            <Dialog.Close className="icon-button" aria-label="Cerrar" disabled={closeDisabled}>
              <X size={20} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
