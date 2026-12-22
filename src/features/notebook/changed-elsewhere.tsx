/** Shows a text saved from another place and asks which one to keep. */
export function ChangedElsewhere({
  message,
  saved,
  disabled,
  onJoin,
  onUseSaved,
  onKeepMine,
}: {
  message: string;
  saved: string;
  disabled: boolean;
  /** Offered only when both texts have something the other lacks. */
  onJoin?: () => void;
  onUseSaved: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div className="notebook-changed" role="alert">
      <p>{message}</p>
      <blockquote>{saved || "(vacío)"}</blockquote>
      {onJoin && (
        <button type="button" className="primary" disabled={disabled} onClick={onJoin}>
          Juntar los dos
        </button>
      )}
      <button type="button" className="secondary" disabled={disabled} onClick={onUseSaved}>
        Usar el guardado
      </button>
      <button type="button" className="secondary" disabled={disabled} onClick={onKeepMine}>
        Seguir con el mío
      </button>
    </div>
  );
}
