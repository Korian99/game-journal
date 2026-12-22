import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveReminder } from "@/features/notebook/save-reminder";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { emptyRecord } from "@/lib/types";

const id = "20000000-0000-4000-8000-000000000001";
const saved = {
  ...emptyRecord,
  id,
  gameId: "30000000-0000-4000-8000-000000000001",
  title: "Game in progress",
  status: "playing",
  reminder: "Antes",
  updated_at: "2026-12-20T10:00:00Z",
} as JournalEntry;

/** A journal with one game, and what the server has for it. */
function journal(server: Partial<JournalEntry> = {}) {
  let entry = saved;
  return {
    getRecord: (wanted: string) => (wanted === id ? entry : undefined),
    acceptRecord: vi.fn((next: JournalEntry) => void (entry = next)),
    refreshRecords: vi.fn(async () => void (entry = { ...entry, ...server })),
    isBeingEdited: vi.fn(() => false),
  };
}
const answer = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
const change = { id, reminder: "Después", previous: "Antes" };

beforeEach(() => vi.stubGlobal("navigator", { onLine: true }));
afterEach(() => vi.unstubAllGlobals());

it("shows the version that the server saved", async () => {
  const record = { ...saved, reminder: "Después", updated_at: "2026-12-20T11:00:00Z" };
  answer(200, { id, gameId: saved.gameId, record });
  const target = journal();
  await saveReminder(change, target);
  expect(target.acceptRecord).toHaveBeenCalledWith(expect.objectContaining(record));
});

it("sends nothing when the reminder changed since the draft began, or the game is being edited", async () => {
  answer(200, {});
  await expect(
    saveReminder({ ...change, previous: "Otra cosa" }, journal()),
  ).rejects.toThrow("El recordatorio cambió");
  await expect(
    saveReminder(change, { ...journal(), isBeingEdited: () => true }),
  ).rejects.toThrow("Guardá o cancelá la edición actual");
  expect(fetch).not.toHaveBeenCalled();
});

it("counts as saved when only the answer was lost", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(TypeError("Failed to fetch"))));
  const target = journal({ reminder: "Después" });
  await expect(saveReminder(change, target)).resolves.toBeUndefined();
  expect(target.refreshRecords).toHaveBeenCalledOnce();
});

it("reads the game again when it changed elsewhere, and says so", async () => {
  answer(409, { error: "Conflict", code: "CONFLICT" });
  const target = journal({ reminder: "De otro lado" });
  await expect(saveReminder(change, target)).rejects.toThrow(
    "La partida cambió. Revisá el recordatorio",
  );
  expect(target.getRecord(id)?.reminder).toBe("De otro lado");
});
