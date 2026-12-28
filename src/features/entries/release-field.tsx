"use client";
import { useState } from "react";
import {
  recordRelease,
  releaseQuarters,
  releaseSeasons,
  unknownReleaseDate,
  type ReleaseInfo,
} from "@/lib/releases";
import type { JournalRecord } from "@/lib/types";

type Kind = ReleaseInfo["kind"];
export function ReleaseField({
  record,
  onChange,
  form,
  error,
}: {
  record: Pick<JournalRecord, "release" | "year">;
  onChange: (release: string) => void;
  form: string;
  error: string;
}) {
  const initial = recordRelease(record);
  const [kind, setKind] = useState<Kind>(initial.kind);
  const [year, setYear] = useState(
    "year" in initial ? String(initial.year) : "",
  );
  const [date, setDate] = useState(
    initial.kind === "date" ? initial.value : "",
  );
  const [season, setSeason] = useState(
    initial.kind === "season" ? initial.season : "spring",
  );
  const [quarter, setQuarter] = useState(
    initial.kind === "quarter" ? initial.quarter : "q1",
  );
  function update(mode: Kind, y = year, d = date, s = season, q = quarter) {
    if (mode === "unknown-date") {
      onChange(unknownReleaseDate);
      return;
    }
    onChange(
      mode === "unknown"
        ? ""
        : mode === "date"
          ? d || "date"
          : mode === "season"
            ? y + "-" + s
            : mode === "quarter"
              ? y + "-" + q
              : y || "year",
    );
  }
  return (
    <fieldset className="release-field">
      <legend>Lanzamiento</legend>
      <div className="form-grid">
        <label>
          Precisión del lanzamiento
          <select
            form={form}
            value={kind}
            onChange={(e) => {
              const mode = e.target.value as Kind;
              setKind(mode);
              update(mode);
            }}
          >
            <option value="unknown">Sin fecha</option>
            <option value="unknown-date">Fecha desconocida</option>
            <option value="date">Fecha exacta</option>
            <option value="season">Temporada</option>
            <option value="quarter">Trimestre</option>
            <option value="year">Año</option>
          </select>
        </label>
        {kind === "date" && (
          <label>
            Fecha de lanzamiento
            <input
              form={form}
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                update(kind, year, e.target.value);
              }}
            />
          </label>
        )}
        {kind === "season" && (
          <label>
            Temporada de lanzamiento
            <select
              form={form}
              value={season}
              onChange={(e) => {
                setSeason(e.target.value);
                update(kind, year, date, e.target.value);
              }}
            >
              {releaseSeasons.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "quarter" && (
          <label>
            Trimestre de lanzamiento
            <select
              form={form}
              value={quarter}
              onChange={(e) => {
                setQuarter(e.target.value);
                update(kind, year, date, season, e.target.value);
              }}
            >
              {releaseQuarters.map((q) => (
                <option key={q} value={q}>
                  {q.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
        )}
        {(kind === "season" || kind === "quarter" || kind === "year") && (
          <label>
            Año de lanzamiento
            <input
              form={form}
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                update(kind, e.target.value);
              }}
            />
          </label>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
