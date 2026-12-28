"use client";
import { useState } from "react";
import { SettingsModule } from "@/features/settings/settings-module";
import { apiRequest } from "@/lib/api-client";
import { saveResponseSchema } from "@/lib/contracts";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { Offer } from "@/lib/types";
import { recordSchema } from "@/lib/validation";
import { steamHoursSchema } from "./contracts";
import {
  reviewSteamHours,
  type SteamHoursReview,
  type SteamHoursRow,
} from "./steam-hours";
import { SteamHoursDialog } from "./steam-hours-dialog";

export function SteamHoursPanel({
  records,
  offers,
  ready,
  disabled,
  getRecord,
  onSaved,
  onNotice,
}: {
  records: JournalEntry[];
  offers: Offer[];
  ready: boolean;
  disabled: boolean;
  getRecord: (id: string) => JournalEntry | undefined;
  onSaved: (entry: JournalEntry) => void;
  onNotice: (message: string) => void;
}) {
  const [review, setReview] = useState<SteamHoursReview | null>(null),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [saveError, setSaveError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    setSaveError("");
    try {
      const { games } = await apiRequest(
        "/api/steam-hours",
        "GET",
        undefined,
        steamHoursSchema,
      );
      setReview(reviewSteamHours(records, offers, games));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function saveRow({ entry, steamHours }: SteamHoursRow) {
    const current = getRecord(entry.id);
    if (!current || current.hours !== entry.hours)
      throw Error("La partida cambió desde que se abrió la lista.");
    const { record } = await apiRequest(
      "/api/records",
      "POST",
      recordSchema.parse({ ...current, hours: steamHours }),
      saveResponseSchema,
    );
    if (!record) throw Error("No se pudo confirmar el cambio.");
    onSaved(record);
  }

  async function save(rows: SteamHoursRow[]) {
    setSaving(true);
    setSaveError("");
    const failed: string[] = [];
    const saved = new Set<string>();
    let reason = "";
    for (const row of rows) {
      try {
        await saveRow(row);
        saved.add(row.entry.id);
      } catch (failure) {
        failed.push(row.entry.title);
        reason ||= (failure as Error).message;
      }
    }
    setSaving(false);
    if (saved.size)
      onNotice(
        saved.size === 1
          ? "Horas guardadas en 1 juego."
          : `Horas guardadas en ${saved.size} juegos.`,
      );
    if (!failed.length) {
      setReview(null);
      return;
    }
    // What was saved leaves the list, so a retry only repeats what failed.
    const pending = (list: SteamHoursRow[]) =>
      list.filter((row) => !saved.has(row.entry.id));
    setReview((current) =>
      current && {
        ...current,
        missing: pending(current.missing),
        different: pending(current.different),
        replayed: pending(current.replayed),
      },
    );
    setSaveError(`No se guardó: ${failed.join(", ")}. ${reason}`);
  }

  return (
    <SettingsModule id="steam-hours" title="Horas de Steam">
      <p>Compará tus horas con las de Steam antes de guardarlas.</p>
      <button
        className="primary"
        disabled={disabled || !ready || loading}
        onClick={() => void load()}
      >
        {loading ? "Consultando Steam…" : "Traer horas de Steam"}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="fine-print">
        Solo juegos con página de Steam jugados en PC o Steam Deck.
      </p>
      {review && (
        <SteamHoursDialog
          review={review}
          saving={saving}
          disabled={disabled}
          error={saveError}
          onClose={() => setReview(null)}
          onSave={(rows) => void save(rows)}
        />
      )}
    </SettingsModule>
  );
}
