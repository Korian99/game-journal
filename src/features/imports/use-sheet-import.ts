import { useState } from "react";
import { apiRequest } from "@/lib/api-client";
import { importBatchSchema, type ImportBatch } from "./contracts";
import { pickSpreadsheet } from "./google";

/** Reads a Google spreadsheet, and holds the result until the person reviews it. */
export function useSheetImport({
  setBusy,
  setError,
}: {
  setBusy: (busy: boolean) => void;
  setError: (error: string) => void;
}) {
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  return {
    batch,
    close: () => setBatch(null),
    async start() {
      setBusy(true);
      try {
        const selection = await pickSpreadsheet();
        setBatch(
          await apiRequest("/api/import", "POST", selection, importBatchSchema),
        );
      } catch (failure) {
        setError((failure as Error).message);
      } finally {
        setBusy(false);
      }
    },
  };
}
