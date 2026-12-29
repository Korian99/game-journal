import { beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { DELETE, GET, PATCH, POST } from "@/app/api/friends/route";
import { GET as FEED } from "@/app/api/friends/feed/route";
import { DELETE as UNREACT, POST as REACT } from "@/app/api/friends/reactions/route";
import { GET as SCORES } from "@/app/api/friends/scores/route";
import { PATCH as RENAME } from "@/app/api/account/route";
import { editedChanges, feedItemSchema } from "@/features/friends/friends";

const me = "10000000-0000-4000-8000-000000000001";
const nico = "10000000-0000-4000-8000-000000000002";
const sofi = "10000000-0000-4000-8000-000000000003";
const entry = "20000000-0000-4000-8000-000000000001";
const session = "50000000-0000-4000-8000-000000000001";

function chain(result: unknown) {
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const key of ["select", "eq", "neq", "update"]) query[key] = vi.fn(() => query);
  query.maybeSingle = vi.fn(async () => result);
  (query as unknown as PromiseLike<unknown>).then = ((resolve: (v: unknown) => void) =>
    resolve(result)) as never;
  return query;
}

const request = (method: string, body?: unknown, search = "") =>
  new Request("http://fixture/api/friends" + search, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

let tables: Record<string, ReturnType<typeof chain>>;
const rpc = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  tables = {
    members: chain({
      data: [
        { id: sofi, display_name: "Sofi" },
        { id: nico, display_name: "Nico" },
      ],
      error: null,
    }),
    friendships: chain({
      data: [{ friend_id: nico, show_reviews: true, show_sessions: false, show_details: true }],
      error: null,
    }),
  };
  rpc.mockResolvedValue({ data: null, error: null });
  auth.mockResolvedValue({
    user: { id: me },
    member: { display_name: "Mateo", role: "admin" },
    db: { from: (name: string) => tables[name], rpc },
  });
});

describe("/api/friends", () => {
  it("lists friends with their switches and the people you can add back", async () => {
    const response = await GET();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      friends: [{ id: nico, name: "Nico", show_reviews: true, show_sessions: false, show_details: true }],
      others: [{ id: sofi, name: "Sofi" }],
    });
    expect(tables.friendships.eq).toHaveBeenCalledWith("member_id", me);
    expect(tables.members.neq).toHaveBeenCalledWith("id", me);
  });

  it("adds and removes friends through the two-sided functions", async () => {
    expect((await POST(request("POST", { friendId: nico }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("add_friend", { friend: nico });
    expect((await DELETE(request("DELETE", { friendId: nico }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("remove_friend", { friend: nico });
    expect((await POST(request("POST", { friendId: "nope" }))).status).toBe(400);
  });

  it("changes only your own switches toward one friend", async () => {
    tables.friendships = chain({ data: { friend_id: nico }, error: null });
    expect((await PATCH(request("PATCH", { friendId: nico, show_details: false }))).status).toBe(200);
    expect(tables.friendships.update).toHaveBeenCalledWith({ show_details: false });
    expect(tables.friendships.eq).toHaveBeenCalledWith("member_id", me);
    expect(tables.friendships.eq).toHaveBeenCalledWith("friend_id", nico);
    expect((await PATCH(request("PATCH", { friendId: nico }))).status).toBe(400);
    tables.friendships = chain({ data: null, error: null });
    expect((await PATCH(request("PATCH", { friendId: nico, show_reviews: false }))).status).toBe(404);
  });
});

describe("/api/friends/reactions", () => {
  it("adds and takes back a reaction, and accepts only the five emojis", async () => {
    const target = { kind: "review", id: entry, emoji: "🔥" };
    const saved = { post_kind: "review", post: entry, reaction: "🔥" };
    expect((await REACT(request("POST", target))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("set_feed_reaction", { ...saved, active: true });
    expect((await UNREACT(request("DELETE", target))).status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("set_feed_reaction", { ...saved, active: false });
    expect((await REACT(request("POST", { ...target, emoji: "❤️" }))).status).toBe(400);
    expect(rpc).toHaveBeenCalledTimes(2);
    rpc.mockResolvedValue({ data: null, error: { message: "NOT_FOUND" } });
    expect((await REACT(request("POST", target))).status).toBe(404);
  });
});

describe("/api/friends/scores", () => {
  it("returns validated scores and drops unsafe covers", async () => {
    rpc.mockResolvedValue({
      data: [
        { friendId: nico, title: "Silksong", cover: { providerUrl: "javascript:alert(1)" }, rating: 90 },
        { friendId: nico, title: "Sin puntaje", cover: null, rating: null },
      ],
      error: null,
    });
    const response = await SCORES();
    expect(rpc).toHaveBeenCalledWith("read_friend_scores");
    expect(await response.json()).toEqual({ scores: [{ friendId: nico, title: "Silksong", rating: 90 }] });
  });
});

describe("/api/friends/feed", () => {
  const review = {
    kind: "review",
    id: entry,
    at: "2026-12-21T10:00:00+00:00",
    friendId: nico,
    friend: "Nico",
    title: "Silksong",
    cover: { providerUrl: "javascript:alert(1)" },
    status: "completed",
    rating: 9,
    reason: "La música",
    comments: null,
  };
  const played = {
    kind: "session",
    id: session,
    at: "2026-12-21T09:00:00+00:00",
    friendId: nico,
    friend: "Nico",
    title: "Hades II",
    cover: null,
    status: "playing",
    playedOn: "2026-12-20",
    hours: 1.5,
    note: "Le gané a Hécate",
  };

  it("returns validated posts, drops unsafe covers and pages back", async () => {
    rpc.mockResolvedValue({ data: [review, played, { kind: "other" }], error: null });
    const response = await FEED(request("GET", undefined, "?limit=3&before=2026-12-22T00:00:00Z"));
    expect(rpc).toHaveBeenCalledWith("read_friend_feed", {
      before: "2026-12-22T00:00:00Z",
      max_items: 3,
    });
    const body = await response.json();
    expect(body.items).toEqual([
      { ...review, cover: null, mine: false, reactions: [] },
      { ...played, mine: false, reactions: [] },
    ]);
    expect(body.nextBefore).toBe(`${played.at}|session|${session}`);
  });

  it("continues after the exact post, also one this version does not know", async () => {
    const unknown = { ...played, kind: "future", id: entry };
    rpc.mockResolvedValue({ data: [review, unknown], error: null });
    const { items, nextBefore } = await (await FEED(request("GET", undefined, "?limit=2"))).json();
    expect(items).toHaveLength(1);
    expect(nextBefore).toBe(`${unknown.at}|future|${entry}`);

    const response = await FEED(request("GET", undefined, "?limit=2&before=" + encodeURIComponent(nextBefore)));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenLastCalledWith("read_friend_feed", {
      before: unknown.at,
      max_items: 2,
      before_kind: "future",
      before_id: entry,
    });
  });

  it("rejects a broken cursor before reading", async () => {
    for (const before of ["yesterday", played.at + "|session", played.at + "|session|x", played.at + "||" + session, "|session|" + session])
      expect((await FEED(request("GET", undefined, "?before=" + encodeURIComponent(before)))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reads started-playing posts and marks your own", async () => {
    const started = { ...played, kind: "started", id: entry, device: "Switch 2", mine: true };
    rpc.mockResolvedValue({ data: [started], error: null });
    const body = await (await FEED(request("GET"))).json();
    expect(body.items).toEqual([
      {
        kind: "started",
        id: entry,
        at: played.at,
        friendId: nico,
        friend: "Nico",
        title: "Hades II",
        cover: null,
        status: "playing",
        device: "Switch 2",
        mine: true,
        reactions: [],
      },
    ]);
  });

  it("reads finished and dropped posts with their score", async () => {
    const finished = { kind: "finished", id: entry, at: played.at, friendId: nico, friend: "Nico", title: "Hades II", cover: null, status: "abandoned", device: null, rating: 70 };
    rpc.mockResolvedValue({ data: [finished, { ...finished, rating: "x" }], error: null });
    const body = await (await FEED(request("GET"))).json();
    expect(body.items).toEqual([
      { ...finished, mine: false, reactions: [] },
      { ...finished, rating: null, mine: false, reactions: [] },
    ]);
  });

  it("reads edit posts with the fields that changed", async () => {
    const edit = { kind: "edit", id: entry, at: played.at, friendId: nico, friend: "Nico", title: "Hades II", cover: null, status: "paused", fields: ["hours", "device"] };
    const changes = { hours: 12.5, device: "Switch 2" };
    rpc.mockResolvedValue({ data: [{ ...edit, changes }, { ...edit, fields: "x", changes: "x" }], error: null });
    const body = await (await FEED(request("GET"))).json();
    expect(body.items).toEqual([
      { ...edit, changes, mine: false, reactions: [] },
      { ...edit, fields: [], changes: {}, mine: false, reactions: [] },
    ]);
  });

  it("names what each edited field changed to", () => {
    const reminder = "Volver a la zona del pantano con el gancho y buscar el cofre que falta";
    expect(
      editedChanges(
        ["device", "hours", "status", "scale", "release", "memorability", "cover", "pages", "period", "reminder", "title", "unknown"],
        { device: "Switch 2", hours: 12.5, status: "paused", scale: "aaa", release: "2027-03-05", memorability: 8, cover: {}, pages: ["a", "b"], period: "", reminder },
      ).map(({ label, value, long }) => [label, value, long]),
    ).toEqual([
      ["Consola", "Switch 2", false],
      ["Hs. jugadas", "12,5 h", false],
      ["Estado", "En pausa", false],
      ["Escala", "AAA", false],
      ["Lanzamiento", "05/03/2027", false],
      ["Memorabilidad", "8/10", false],
      ["Portada", null, false],
      ["Páginas", "2 páginas", false],
      ["Período", "—", false],
      ["Recordatorio", reminder, true],
      // Older posts without the new value show only the field.
      ["Nombre", null, false],
    ]);
  });

  it("keeps the cover when the page parses the API response again", async () => {
    const cover = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3917700/capsule.jpg";
    rpc.mockResolvedValue({ data: [{ ...played, cover: { provider: "steam", providerUrl: cover } }], error: null });
    const body = await (await FEED(request("GET"))).json();
    expect(body.items[0].cover).toBe(cover);
    expect(feedItemSchema.parse(body.items[0]).cover).toBe(cover);
    expect(feedItemSchema.parse({ ...body.items[0], cover: "javascript:alert(1)" }).cover).toBeNull();
  });

  it("stops paging when the last page is short", async () => {
    rpc.mockResolvedValue({ data: [played], error: null });
    const body = await (await FEED(request("GET"))).json();
    expect(rpc).toHaveBeenCalledWith("read_friend_feed", { before: null, max_items: 30 });
    expect(body.nextBefore).toBeNull();
    expect((await FEED(request("GET", undefined, "?limit=500"))).status).toBe(400);
  });
});

describe("PATCH /api/account", () => {
  it("renames yourself by default and someone else when asked", async () => {
    expect((await RENAME(request("PATCH", { name: "  Mateo " }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("set_member_name", { target: me, name: "Mateo" });
    await RENAME(request("PATCH", { memberId: nico, name: "Nico" }));
    expect(rpc).toHaveBeenCalledWith("set_member_name", { target: nico, name: "Nico" });
    const tooLong = await RENAME(request("PATCH", { name: "x".repeat(41) }));
    expect(tooLong.status).toBe(400);
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Solo administrador" } });
    expect((await RENAME(request("PATCH", { memberId: nico, name: "Nico" }))).status).toBe(403);
  });
});
