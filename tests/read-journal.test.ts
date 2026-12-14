import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readJournal } from "../src/features/journal/read-journal";
import type { authorized } from "../src/lib/auth";

type Session = Pick<Awaited<ReturnType<typeof authorized>>, "db" | "member">;
type Result = { data: unknown; error: { code: string; message: string } | null };
const member = { id: "10000000-0000-4000-8000-000000000001", display_name: "Fixture", role: "member" as const };
const record = { id: "20000000-0000-4000-8000-000000000001", title: "Saved game", status: "completed", started: null };

function session(records: Result, offers: Result) {
  const rpc = vi.fn().mockResolvedValue(records);
  const select = vi.fn().mockResolvedValue(offers);
  const from = vi.fn().mockReturnValue({ select });
  return { value: { db: { rpc, from }, member } as unknown as Session, rpc, from };
}

it("reads the member's games and prices in the shape the app uses", async () => {
  const { value, rpc, from } = session({ data: [record], error: null }, { data: [], error: null });
  const journal = await readJournal(value);
  expect(rpc).toHaveBeenCalledWith("list_records");
  expect(from).toHaveBeenCalledWith("offers");
  expect(journal.member).toEqual(member);
  expect(journal.offers).toEqual([]);
  expect(journal.records).toEqual([expect.objectContaining({ title: "Saved game", started: "" })]);
});

it("fails instead of showing an incomplete journal", async () => {
  const failure = { data: null, error: { code: "XX000", message: "down" } };
  await expect(readJournal(session(failure, { data: [], error: null }).value)).rejects.toThrow();
  await expect(readJournal(session({ data: [], error: null }, failure).value)).rejects.toThrow();
  await expect(
    readJournal(session({ data: [{ id: 4 }], error: null }, { data: [], error: null }).value),
  ).rejects.toThrow();
});
