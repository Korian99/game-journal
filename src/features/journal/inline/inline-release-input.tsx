"use client";
import { useState } from "react";
import {
  parseRelease,
  releaseQuarters,
  releaseSeasons,
  unknownReleaseDate,
} from "@/lib/releases";
import { currentYear } from "@/lib/dates";
export function InlineReleaseInput({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const release = parseRelease(value);
  const [kind, setKind] = useState(release.kind);
  const [year, setYear] = useState(
    "year" in release ? String(release.year) : currentYear(),
  );
  const [season, setSeason] = useState(
    release.kind === "season" ? release.season : "spring",
  );
  const [quarter, setQuarter] = useState(
    release.kind === "quarter" ? release.quarter : "q1",
  );
  const part =
    kind === "season" ? "-" + season : kind === "quarter" ? "-" + quarter : "";
  return (
    <span className="inline-release-input">
      <select
        data-inline-input
        aria-label="Tipo de lanzamiento"
        disabled={disabled}
        value={kind}
        onChange={(event) => {
          const mode = event.target.value as typeof kind;
          setKind(mode);
          if (mode === "unknown-date") {
            onChange(unknownReleaseDate);
            return;
          }
          onChange(
            mode === "unknown" || mode === "date"
              ? ""
              : year +
                  (mode === "season"
                    ? "-" + season
                    : mode === "quarter"
                      ? "-" + quarter
                      : ""),
          );
        }}
      >
        <option value="unknown">Sin fecha</option>
        <option value="unknown-date">Fecha desconocida</option>
        <option value="date">Fecha exacta</option>
        <option value="season">Temporada</option>
        <option value="quarter">Trimestre</option>
        <option value="year">Año</option>
      </select>
      {kind === "date" && (
        <input
          type="date"
          aria-label="Fecha de lanzamiento"
          disabled={disabled}
          value={release.kind === "date" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {(kind === "season" || kind === "quarter" || kind === "year") && (
        <input
          aria-label="Año de lanzamiento"
          inputMode="numeric"
          disabled={disabled}
          value={year}
          maxLength={4}
          onChange={(event) => {
            setYear(event.target.value);
            onChange(event.target.value + part);
          }}
        />
      )}
      {kind === "season" && (
        <select
          aria-label="Temporada de lanzamiento"
          disabled={disabled}
          value={season}
          onChange={(event) => {
            setSeason(event.target.value);
            onChange(year + "-" + event.target.value);
          }}
        >
          {releaseSeasons.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      )}
      {kind === "quarter" && (
        <select
          aria-label="Trimestre de lanzamiento"
          disabled={disabled}
          value={quarter}
          onChange={(event) => {
            setQuarter(event.target.value);
            onChange(year + "-" + event.target.value);
          }}
        >
          {releaseQuarters.map((item) => (
            <option key={item} value={item}>
              {item.toUpperCase()}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}
