import { describe, expect, it } from "vitest";
import { excerpt, searchTexts, writtenTexts } from "@/features/search/text-search";
import type { PlaySession } from "@/features/sessions/play-sessions";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { emptyRecord } from "@/lib/types";

const game = (title: string, texts: Partial<JournalEntry>): JournalEntry => ({
  ...emptyRecord, id: title, gameId: title, title, ...texts,
});
const session = (id: string, entry_id: string, played_on: string, note: string): PlaySession => ({
  id, entry_id, played_on, note, hours: null, created_at: played_on + "T20:00:00Z",
});
const marked = (text: string, query: string) =>
  excerpt(text, query).map((part) => (part.match ? `[${part.text}]` : part.text)).join("");

describe("searchTexts", () => {
  const texts = writtenTexts(
    [
      game("Tunic", { reason: "Me recordó al primer Zelda", impression: "Un manual precioso" }),
      game("Hades II", { review_details: "Volví después de ZELDA." }),
    ],
    [
      session("vieja", "Tunic", "2025-12-01", "Zelda otra vez"),
      session("nueva", "Tunic", "2025-12-14", "Sigo pensando en Zelda"),
      session("ajena", "Borrado", "2025-12-14", "Zelda"),
    ],
  );
  const found = (query: string) => searchTexts(texts, query).map(({ entry, where }) => `${entry.title}: ${where}`);

  it("finds each field and session, by game, the newest session first", () => {
    expect(found("zelda")).toEqual([
      "Hades II: Comentarios adicionales",
      "Tunic: Por qué",
      "Tunic: Sesión del 14 dic 2025",
      "Tunic: Sesión del 1 dic 2025",
    ]);
  });
  it("ignores accents and needs every word in the same text", () => {
    expect(found("RECORDO, zelda")).toEqual(["Tunic: Por qué"]);
    expect(found("manual zelda")).toEqual([]);
  });
  it("waits for three letters", () => {
    expect(found("ze")).toEqual([]);
    expect(found(" ¡! ")).toEqual([]);
  });
});

describe("excerpt", () => {
  it("marks the text as it was written, with its accents", () => {
    expect(marked("La canción, ¡qué CANCIÓN!", "cancion")).toBe("La [canción], ¡qué [CANCIÓN]!");
    expect(marked("La cancio\u0301n final", "cancion")).toBe("La [cancio\u0301n] final");
    expect(marked("🎮 Jefe\nfinal", "final jefe")).toBe("🎮 [Jefe] [final]");
  });
  it("cuts a long text around the match, between words", () => {
    const text = "palabra ".repeat(60) + "dragón " + "después ".repeat(60);
    const result = marked(text, "dragon");
    expect(result).toMatch(/^…(palabra )+\[dragón\]( después)+…$/);
    expect(result.length).toBeLessThan(170);
  });
  it("cuts a long text without spaces too", () => {
    expect(marked("a".repeat(300) + "dragón" + "b".repeat(300), "dragon")).toMatch(/^…\[dragón\]b+…$/);
  });
});
