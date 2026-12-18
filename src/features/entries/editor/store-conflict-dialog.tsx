"use client";
import { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import type {
  StorePreviewConflict,
  StorePreviewConflictField,
} from "../store-preview-conflicts";

const fieldLabels: Record<StorePreviewConflictField, string> = {
  title: "Título",
  release: "Fecha de salida",
  cover: "Portada",
};

const storeNames = { steam: "Steam", nintendo: "Nintendo" } as const;

function ConflictValue({
  conflict,
  value,
}: {
  conflict: StorePreviewConflict;
  value: string;
}) {
  if (conflict.field === "cover")
    return <img className="store-conflict-cover" src={value} alt="" />;
  return <span>{value}</span>;
}

function StoreConflictDialogContent({
  conflicts,
  onApply,
  onCancel,
}: {
  conflicts: StorePreviewConflict[];
  onApply: (replace: Set<StorePreviewConflictField>) => void;
  onCancel: () => void;
}) {
  const [replace, setReplace] = useState<Set<StorePreviewConflictField>>(
    () => new Set(),
  );
  return (
    <div className="modal-body store-conflict">
      <p>
        Marcá lo que querés reemplazar. Lo que no marques queda como está. El
        enlace y las plataformas se agregan igual.
      </p>
      <ul className="store-conflict-list">
        {conflicts.map((conflict) => (
          <li key={conflict.field}>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={replace.has(conflict.field)}
                onChange={(event) =>
                  setReplace((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.add(conflict.field);
                    else next.delete(conflict.field);
                    return next;
                  })
                }
              />
              Reemplazar {fieldLabels[conflict.field].toLowerCase()}
            </label>
            <dl className="store-conflict-values">
              <dt>Actual</dt>
              <dd>
                <ConflictValue conflict={conflict} value={conflict.current} />
              </dd>
              <dt>Tienda</dt>
              <dd>
                <ConflictValue conflict={conflict} value={conflict.incoming} />
              </dd>
            </dl>
          </li>
        ))}
      </ul>
      <div className="button-row">
        <button type="button" className="secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => onApply(replace)}
        >
          Aplicar
        </button>
      </div>
    </div>
  );
}

export function StoreConflictDialog({
  store,
  ...props
}: {
  store: keyof typeof storeNames;
  conflicts: StorePreviewConflict[];
  onApply: (replace: Set<StorePreviewConflictField>) => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      open
      onClose={props.onCancel}
      title={storeNames[store] + " tiene datos distintos"}
    >
      <StoreConflictDialogContent {...props} />
    </Modal>
  );
}
