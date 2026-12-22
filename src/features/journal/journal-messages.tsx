import { useEffect } from "react";

const noticeTime = 2500;
const resourceNames: Record<string, string> = {
  records: "Juegos",
  offers: "Precios",
  notifications: "Notificaciones",
};

/** What the app tells the person: connection, failed readings, errors and notices. */
export function JournalMessages({
  online,
  warnings,
  onRetry,
  error,
  onCloseError,
  notice,
  onCloseNotice,
  undo,
}: {
  online: boolean;
  warnings: { name: string; message: string; stale: boolean }[];
  onRetry: () => void;
  error: string;
  onCloseError: () => void;
  notice: string;
  /** Also called on its own after a moment, so it must not change between renders. */
  onCloseNotice: () => void;
  /** Set while the last deleted entry can be brought back. */
  undo?: { disabled: boolean; onUndo: () => void };
}) {
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(onCloseNotice, noticeTime);
    return () => window.clearTimeout(timeout);
  }, [notice, onCloseNotice]);
  return (
    <>
      {!online && (
        <div className="banner" role="status">
          Sin conexión. Los precios pueden estar desactualizados.
        </div>
      )}
      {online &&
        warnings.map((warning) => (
          <div className="banner error" role="alert" key={warning.name}>
            {resourceNames[warning.name]}: {warning.message}{" "}
            {warning.stale && "Se conserva la última versión."}
            <button onClick={onRetry}>Reintentar</button>
          </div>
        ))}
      <div className="floating-messages">
        {error && (
          <div className="banner error" role="alert">
            {error}
            <button onClick={onCloseError} aria-label="Cerrar error">
              ×
            </button>
          </div>
        )}
        {notice && (
          <div className="banner" role="status">
            {notice}
            <button onClick={onCloseNotice} aria-label="Cerrar aviso">
              ×
            </button>
          </div>
        )}
        {undo && (
          <div className="banner" role="status">
            Entrada en Papelera.
            <button disabled={undo.disabled} onClick={undo.onUndo}>
              Deshacer
            </button>
          </div>
        )}
      </div>
    </>
  );
}
