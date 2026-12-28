"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnchoredDialog, type Anchor } from "@/components/ui/anchored-dialog";
import { Modal } from "@/components/ui/dialog";
import { useOverlayHistory } from "@/hooks/use-overlay-history";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useUnsavedWork } from "@/hooks/use-unsaved-work";
import {
  addSession,
  checkDraft,
  draftTyped,
  emptyDraft,
  sessionFailure,
  type SessionDraft,
} from "./session-draft";
import "./play-sessions.css";

const title = "Anotar sesión";

/** Writes one session of a game without opening its page. */
export function QuickSession({
  entryId,
  gameTitle,
  trigger,
  anchor,
  online,
  onClose,
  onAdded,
}: {
  entryId: string;
  gameTitle: string;
  trigger: HTMLElement;
  /** Where it hangs on wide screens. Phones show it at the foot of the screen. */
  anchor: Anchor;
  online: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const phone = useMediaQuery("(max-width: 760px)");
  const [draft, setDraft] = useState<SessionDraft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const keepWriting = useRef<HTMLButtonElement>(null);
  const typed = draftTyped(draft);
  useUnsavedWork("quickSession", typed || saving);
  useEffect(() => {
    if (confirmDiscard) keepWriting.current?.focus();
  }, [confirmDiscard]);

  function requestClose() {
    if (saving) return false;
    if (typed) {
      setConfirmDiscard(true);
      return false;
    }
    onClose();
    return true;
  }
  function update(change: Partial<SessionDraft>) {
    setDraft((current) => ({ ...current, ...change }));
    setError("");
  }
  async function save() {
    if (saving || !online) return;
    const checked = checkDraft(draft);
    if (!checked.values) return setError(checked.error);
    setSaving(true);
    setError("");
    try {
      await addSession(entryId, checked.values);
      onAdded();
    } catch (failed) {
      setError(sessionFailure(failed, "No se pudo guardar la sesión."));
      setSaving(false);
    }
  }
  function returnFocus(event: Event) {
    event.preventDefault();
    if (trigger.isConnected) trigger.focus();
  }

  const body = confirmDiscard ? (
    <section className="quick-discard">
      <h3>Descartar sesión</h3>
      <p>Lo que escribiste todavía no se guardó.</p>
      <div className="button-row">
        <button
          type="button"
          className="secondary"
          ref={keepWriting}
          onClick={() => setConfirmDiscard(false)}
        >
          Seguir escribiendo
        </button>
        <button type="button" className="text-button danger" onClick={onClose}>
          Descartar
        </button>
      </div>
    </section>
  ) : (
    <form
      className="play-sessions-form quick-session-form"
      aria-label="Nueva sesión"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="play-sessions-note">
        <span>¿Qué pasó hoy?</span>
        <input
          type="text"
          autoFocus
          maxLength={2000}
          placeholder="Una línea sobre la sesión"
          value={draft.note}
          disabled={saving}
          onChange={(event) => update({ note: event.target.value })}
        />
      </label>
      <label>
        <span>Fecha</span>
        <input
          type="date"
          value={draft.played_on}
          disabled={saving}
          onChange={(event) => update({ played_on: event.target.value })}
        />
      </label>
      <label>
        <span>Horas</span>
        <input
          type="text"
          inputMode="decimal"
          placeholder="—"
          value={draft.hours}
          disabled={saving}
          onChange={(event) => update({ hours: event.target.value })}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!online && (
        <p className="fine-print" role="status">
          Necesitás conexión para anotar sesiones.
        </p>
      )}
      <button type="submit" className="primary" disabled={saving || !online}>
        {saving ? "Guardando…" : "Agregar"}
      </button>
    </form>
  );

  if (phone)
    return (
      <Sheet
        subtitle={gameTitle}
        saving={saving}
        onRequestClose={requestClose}
        onCloseAutoFocus={returnFocus}
      >
        {body}
      </Sheet>
    );
  return (
    <AnchoredDialog
      title={title}
      subtitle={gameTitle}
      anchor={anchor}
      closeDisabled={saving}
      onClose={requestClose}
      onLeave={(target) => {
        // The button that opened it closes it too, with its own click. Something
        // typed stays open: the page can be used to check a detail.
        const onTrigger = target instanceof Node && trigger.contains(target);
        if (!typed && !saving && !onTrigger) onClose();
      }}
      onCloseAutoFocus={(event) => {
        // After a click elsewhere the focus is already where the person wants it.
        if (document.activeElement && document.activeElement !== document.body)
          event.preventDefault();
        else returnFocus(event);
      }}
    >
      <div className="quick-session-body">{body}</div>
    </AnchoredDialog>
  );
}

function Sheet({
  subtitle,
  saving,
  onRequestClose,
  onCloseAutoFocus,
  children,
}: {
  subtitle: string;
  saving: boolean;
  onRequestClose: () => boolean;
  onCloseAutoFocus: (event: Event) => void;
  children: ReactNode;
}) {
  // The phone's Back button closes it, or asks first.
  useOverlayHistory(onRequestClose);
  return (
    <Modal
      open
      title={title}
      variant="sheet"
      closeDisabled={saving}
      onClose={onRequestClose}
      onEscapeKeyDown={(event) => {
        if (saving) event.preventDefault();
      }}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <div className="quick-session-body">
        <p className="quick-editor-title">{subtitle}</p>
        {children}
      </div>
    </Modal>
  );
}
