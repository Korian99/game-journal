import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { DELETE, GET, PATCH, POST } from "@/app/api/sessions/route";
import {
  localToday,
  sessionDayLabel,
  sessionInputSchema,
  sessionTotals,
  sortSessions,
  type PlaySession,
} from "@/features/sessions/play-sessions";

const owner = "10000000-0000-4000-8000-000000000001";
const entry = "20000000-0000-4000-8000-000000000001";
const sessionId = "50000000-0000-4000-8000-000000000001";
const row: PlaySession = {
  id: sessionId,
  entry_id: entry,
  played_on: "2026-12-16",
  note: "Jefe final",
  hours: 2.5,
  created_at: "2026-12-16T22:00:00Z",
};

describe("session input", () => {
  it("accepts decimal commas and an empty amount of hours", () => {
    expect(
      sessionInputSchema.parse({ played_on: "2026-12-16", note: " Jefe ", hours: "1,5" }),
    ).toEqual({ played_on: "2026-12-16", note: "Jefe", hours: 1.5 });
    expect(
      sessionInputSchema.parse({ played_on: "2026-12-16", note: "Jefe", hours: "" }).hours,
    ).toBeNull();
  });

  it.each([
    [{ played_on: "2026-02-30", note: "x", hours: "" }, "Elegí una fecha válida."],
    [{ played_on: "2026-12-16", note: "  ", hours: "" }, "Escribí qué pasó en la sesión."],
    [{ played_on: "2026-12-16", note: "x", hours: "0" }, "Las horas tienen que ser más de 0."],
    [{ played_on: "2026-12-16", note: "x", hours: "25" }, "Una sesión puede tener hasta 24 horas."],
    [{ played_on: "2026-12-16", note: "x", hours: "dos" }, "Escribí las horas como número, por ejemplo 1,5."],
  ])("rejects %j", (input, message) => {
    const result = sessionInputSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(message);
  });
});

it("orders, totals and labels sessions", () => {
  const older = { ...row, id: "a", played_on: "2026-12-02", hours: null };
  const sameDayLater = { ...row, id: "b", created_at: "2026-12-16T23:00:00Z", hours: 1 };
  const sorted = sortSessions([older, row, sameDayLater]);
  expect(sorted.map((item) => item.id)).toEqual(["b", sessionId, "a"]);
  expect(sessionTotals(sorted)).toEqual({ count: 3, hours: 3.5 });
  const today = new Date(2026, 11, 17);
  expect(sessionDayLabel("2026-12-02", today)).toBe("2 dic");
  expect(sessionDayLabel("2025-01-09", today)).toBe("9 ene 2025");
  expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe("2026-01-05");
});

describe("/api/sessions", () => {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    range: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    single: vi.fn(),
    maybeSingle: vi.fn(),
  };
  const from = vi.fn(() => query);
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of ["select", "eq", "order", "insert", "update", "delete"] as const)
      query[key].mockReturnValue(query);
    query.limit.mockResolvedValue({ data: [row], error: null });
    query.single.mockResolvedValue({ data: row, error: null });
    query.maybeSingle.mockResolvedValue({ data: row, error: null });
    auth.mockResolvedValue({ user: { id: owner }, db: { from } });
  });
  const request = (method: string, body?: unknown, search = "") =>
    new Request("http://fixture/api/sessions" + search, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  it("lists only the caller's sessions of one game", async () => {
    const response = await GET(request("GET", undefined, "?entry=" + entry));
    expect(await response.json()).toEqual({ sessions: [row] });
    expect(from).toHaveBeenCalledWith("play_sessions");
    expect(query.eq).toHaveBeenCalledWith("owner_id", owner);
    expect(query.eq).toHaveBeenCalledWith("entry_id", entry);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await GET(request("GET", undefined, "?entry=nope"))).status).toBe(400);
  });

  it("reads all of the caller's sessions for the search, page by page", async () => {
    query.range
      .mockResolvedValueOnce({ data: Array(1000).fill(row), error: null })
      .mockResolvedValueOnce({ data: [row], error: null });
    const response = await GET(request("GET"));
    expect((await response.json()).sessions).toHaveLength(1001);
    expect(query.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(query.eq.mock.calls).toEqual([["owner_id", owner], ["owner_id", owner]]);
  });

  it("creates a session under the caller without touching the entry", async () => {
    const response = await POST(
      request("POST", { entryId: entry, played_on: "2026-12-16", note: "Jefe final", hours: "2,5" }),
    );
    expect(response.status).toBe(200);
    expect(query.insert).toHaveBeenCalledWith({
      owner_id: owner,
      entry_id: entry,
      played_on: "2026-12-16",
      note: "Jefe final",
      hours: 2.5,
    });
    expect(from).not.toHaveBeenCalledWith("playthroughs");
    const invalid = await POST(request("POST", { entryId: entry, played_on: "2026-12-16", note: "" , hours: null }));
    expect(invalid.status).toBe(400);
  });

  it("edits only the date, note and hours, and reports missing sessions", async () => {
    await PATCH(request("PATCH", { id: sessionId, played_on: "2026-12-15", note: "Otro", hours: null }));
    expect(query.update).toHaveBeenCalledWith({ played_on: "2026-12-15", note: "Otro", hours: null });
    expect(query.eq).toHaveBeenCalledWith("id", sessionId);
    expect(query.eq).toHaveBeenCalledWith("owner_id", owner);
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await PATCH(request("PATCH", { id: sessionId, played_on: "2026-12-15", note: "Otro", hours: null }))).status).toBe(404);
  });

  it("deletes one session of the caller", async () => {
    query.maybeSingle.mockResolvedValue({ data: { id: sessionId }, error: null });
    expect((await DELETE(request("DELETE", undefined, "?id=" + sessionId))).status).toBe(200);
    expect(query.delete).toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith("owner_id", owner);
    query.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect((await DELETE(request("DELETE", undefined, "?id=" + sessionId))).status).toBe(404);
  });

  it("turns a refused write on a trashed game into a clear error", async () => {
    query.single.mockResolvedValue({ data: null, error: { message: "new row violates row-level security policy", code: "42501" } });
    const response = await POST(
      request("POST", { entryId: entry, played_on: "2026-12-16", note: "x", hours: null }),
    );
    expect(response.status).toBe(403);
  });
});
