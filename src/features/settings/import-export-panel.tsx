import { Download } from "lucide-react";
import { SettingsModule } from "./settings-module";

export function ImportExportPanel({
  canImport,
  importDisabled,
  onImport,
}: {
  /** Only the administrator imports from Google Sheets. */
  canImport: boolean;
  importDisabled: boolean;
  onImport: () => void;
}) {
  return (
    <SettingsModule id="data" title="Datos">
      {canImport && (
        <>
          <p>Revisá los cambios antes de importar.</p>
          <button className="primary" disabled={importDisabled} onClick={onImport}>
            <Download size={16} />
            Importar desde Google Sheets
          </button>
        </>
      )}
      <div className="button-row">
        <a className="secondary" href="/api/export?format=xlsx">
          Exportar Excel
        </a>
        <a className="secondary" href="/api/export">
          Respaldo JSON
        </a>
        <a className="secondary" href="/api/export?format=csv">
          Exportar CSV
        </a>
      </div>
      <p className="fine-print">
        Excel y JSON incluyen todos tus juegos, páginas e historial de precios.
        JSON incluye también tu Cuaderno. CSV incluye los juegos. Guardá una
        copia fuera de la app.
      </p>
    </SettingsModule>
  );
}
