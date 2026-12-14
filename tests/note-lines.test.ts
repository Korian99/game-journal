import { describe, expect, it } from "vitest";
import { noteGameTitle, readNoteLines } from "../src/features/notebook/note-lines";

describe("noteGameTitle", () => {
  it.each([
    ["Splatoon Raiders - verano?", "Splatoon Raiders"],
    ["Orbitals (coop, Switch 2)", "Orbitals"],
    ["  • Divinity ", "Divinity"],
    ["2. Control Resonant — 2026", "Control Resonant"],
    ["Metroid Prime 4: Beyond", "Metroid Prime 4: Beyond"],
    ["Half-Life", "Half-Life"],
    ["1080° Snowboarding", "1080° Snowboarding"],
    ["   ", ""],
  ])("reads %j as %j", (line, title) => {
    expect(noteGameTitle(line)).toBe(title);
  });
});

it("marks the games that are already in the journal and skips unsearchable lines", () => {
  const lines = readNoteLines(
    "Pokemon Pokopia\n\n---\nOri (Definitive)\nNew one",
    new Set(["pokemon pokopia", "ori definitive"]),
  );
  expect(lines.map(({ title, inJournal }) => [title, inJournal])).toEqual([
    ["Pokemon Pokopia", true],
    ["", false],
    ["", false],
    ["Ori", true],
    ["New one", false],
  ]);
});
