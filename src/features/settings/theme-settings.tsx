"use client";

import { useState } from "react";
import { GameThemeArtwork, gameThemeStyle, presetColors } from "@/features/library/game-theme-dialog";
import { useCoverColors } from "@/features/library/use-cover-colors";
import { effectiveCoverUrl } from "@/lib/covers";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { AppearancePatch } from "./appearance-contracts";
import {
  defaultJournalPalette,
  gamePalettePresets,
  palettePresets,
  type JournalPalette,
  type PaletteMode,
} from "./journal-palette";
import { ManualPalette } from "./manual-palette";
import { PaletteCards } from "./palette-cards";
import { SettingsModule } from "./settings-module";

export function ThemeSettings({
  mode,
  palette,
  nowPlaying,
  onSave,
  onGameColorChange,
}: {
  mode: PaletteMode;
  palette: JournalPalette | null;
  nowPlaying: { entry: JournalEntry; color: string } | null;
  /** Missing until the member is known. Resolves to whether it was saved. */
  onSave?: (patch: AppearancePatch) => Promise<boolean>;
  onGameColorChange: (color: string) => void;
}) {
  const disabled = !onSave;
  const cover = useCoverColors(effectiveCoverUrl(nowPlaying?.entry.cover) ?? undefined);
  const current = palette ?? defaultJournalPalette;
  const gamePresets = nowPlaying ? gamePalettePresets(nowPlaying.color, cover.colors) : [];
  // Colors that no card shows get their own, which stays after trying another palette.
  const [own, setOwn] = useState<JournalPalette | null>(null);
  const known = [...palettePresets, ...gamePresets].some(
    (preset) => JSON.stringify(preset.palette) === JSON.stringify(current),
  );
  if (cover.ready && !known && JSON.stringify(own) !== JSON.stringify(current)) setOwn(current);

  const savePalette = (choice: JournalPalette) =>
    onSave?.({ palette: choice === defaultJournalPalette ? null : choice }) ?? Promise.resolve(false);
  const gameColors: (readonly [label: string, color: string])[] = [
    ...cover.colors.map((color, index) => [`De la portada ${index + 1}`, color] as const),
    ...presetColors.filter(([, color]) => !cover.colors.includes(color)),
  ];
  if (nowPlaying && !gameColors.some(([, color]) => color === nowPlaying.color))
    gameColors.unshift(["Color actual", nowPlaying.color]);

  return (
    <SettingsModule
      id="appearance"
      title="Apariencia"
      className="settings-appearance"
      actions={
        <div className="theme-choice" role="group" aria-label="Tema de color">
          {([["light", "Claro"], ["dark", "Oscuro"]] as const).map(([value, label]) => (
            <button
              key={value}
              className="secondary"
              type="button"
              aria-pressed={mode === value}
              disabled={disabled}
              onClick={() => void onSave?.({ mode: value })}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      <PaletteCards
        title="Paletas"
        presets={own ? [...palettePresets, { label: "Tu paleta", palette: own }] : palettePresets}
        current={current}
        mode={mode}
        disabled={disabled}
        onSelect={(choice) => void savePalette(choice)}
      />
      {nowPlaying && (
        <>
          <PaletteCards
            title={`De la portada de ${nowPlaying.entry.title}`}
            presets={gamePresets}
            current={current}
            mode={mode}
            disabled={disabled}
            onSelect={(choice) => void savePalette(choice)}
          />
          <div className="settings-now-playing">
            <GameThemeArtwork entry={nowPlaying.entry} />
            <p>
              <small>Jugando ahora</small>
              {nowPlaying.entry.title}
            </p>
            <fieldset className="game-theme-swatches">
              <legend className="sr-only">Color de Jugando ahora</legend>
              {gameColors.map(([label, color]) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={nowPlaying.color === color}
                  disabled={disabled}
                  style={gameThemeStyle(color)}
                  onClick={() => onGameColorChange(color)}
                />
              ))}
            </fieldset>
          </div>
        </>
      )}
      <ManualPalette key={mode} palette={current} mode={mode} disabled={disabled} onApply={savePalette} />
    </SettingsModule>
  );
}
