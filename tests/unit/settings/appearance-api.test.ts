import { beforeEach, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { GET, PATCH, PUT } from "@/app/api/appearance/route";
import { namedError } from "@/lib/api-errors";
import { appearanceResponseSchema } from "@/features/settings/appearance-contracts";
import { palettePresets } from "@/features/settings/journal-palette";

const owner = "10000000-0000-4000-8000-000000000001";
const entryId = "20000000-0000-4000-8000-000000000001";
const palette = palettePresets[2].palette;
const maybeSingle = vi.fn(), eq = vi.fn(), select = vi.fn(), from = vi.fn(), rpc = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  maybeSingle.mockResolvedValue({ data: null, error: null });
  eq.mockReturnValue({ maybeSingle });
  select.mockReturnValue({ eq });
  from.mockReturnValue({ select });
  rpc.mockResolvedValue({ data: { mode: "light", palette: null, playthrough_id: null, accent: null }, error: null });
  auth.mockResolvedValue({ user: { id: owner }, db: { from, rpc } });
});

const send = (handler: typeof PUT, method: string, body: unknown) =>
  handler(new Request("http://fixture/api/appearance", { method, body: JSON.stringify(body) }));
const patch = (body: unknown) => send(PATCH, "PATCH", body);

it("loads only the caller's row and returns null before anything is saved", async () => {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ memberId: owner, preferences: null });
  expect(from).toHaveBeenCalledWith("member_appearance");
  expect(select).toHaveBeenCalledWith("mode,palette,playthrough_id,accent");
  expect(eq).toHaveBeenCalledWith("member_id", owner);
});

it("maps the stored row into the client contract", async () => {
  maybeSingle.mockResolvedValue({
    data: { mode: "dark", palette, playthrough_id: entryId, accent: "#346ab4" },
    error: null,
  });
  const body = await (await GET()).json();
  expect(body).toEqual({
    memberId: owner,
    preferences: { mode: "dark", palette, game: { entryId, color: "#346ab4" } },
  });
  expect(appearanceResponseSchema.parse(body)).toEqual(body);
});

it("drops a stored palette that no longer passes validation instead of failing the load", async () => {
  maybeSingle.mockResolvedValue({
    data: { mode: "light", palette: { ...palette, light: { ...palette.light, text: palette.light.bg } }, playthrough_id: null, accent: null },
    error: null,
  });
  const body = await (await GET()).json();
  expect(body.preferences).toEqual({ mode: "light", palette: null, game: null });
  expect(appearanceResponseSchema.parse(body)).toEqual(body);
});

it("initializes with PUT and patches with PATCH through the owner-scoped RPC", async () => {
  const initial = { mode: "light", palette: null, game: null };
  let response = await send(PUT, "PUT", { memberId: owner, patch: initial });
  expect(response.status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith("save_member_appearance", {
    patch: initial, initialize_only: true, expected_game: null,
  });
  rpc.mockResolvedValue({ data: { mode: "light", palette, playthrough_id: null, accent: null }, error: null });
  response = await patch({ memberId: owner, patch: { palette } });
  expect(await response.json()).toEqual({ memberId: owner, preferences: { mode: "light", palette, game: null } });
  expect(rpc).toHaveBeenLastCalledWith("save_member_appearance", {
    patch: { palette }, initialize_only: false, expected_game: null,
  });
});

it("forwards the expected game so a late cover color cannot overwrite a newer pin", async () => {
  const expectedGame = { entryId, color: "#a46b32" };
  await patch({ memberId: owner, patch: { game: { entryId, color: "#9d20ea" } }, expectedGame });
  expect(rpc).toHaveBeenLastCalledWith("save_member_appearance", {
    patch: { game: { entryId, color: "#9d20ea" } }, initialize_only: false, expected_game: expectedGame,
  });
  for (const body of [
    { memberId: owner, patch: { mode: "dark", game: { entryId, color: "#9d20ea" } }, expectedGame },
    { memberId: owner, patch: { game: { entryId: owner, color: "#9d20ea" } }, expectedGame },
    { memberId: owner, patch: { game: null }, expectedGame },
  ]) expect((await patch(body)).status).toBe(400);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("rejects a request from a different member session before writing", async () => {
  const response = await patch({ memberId: entryId, patch: { mode: "dark" } });
  expect(response.status).toBe(409);
  expect((await response.json()).code).toBe("SESSION_CHANGED");
  expect(rpc).not.toHaveBeenCalled();
});

it("validates patches before writing", async () => {
  for (const body of [
    { memberId: owner, patch: {} },
    { memberId: owner, patch: { mode: "sepia" } },
    { memberId: owner, patch: { palette: { ...palette, dark: { ...palette.dark, text: palette.dark.bg } } } },
    { memberId: owner, patch: { game: { entryId: "not-a-uuid", color: "#a46b32" } } },
    { memberId: owner, patch: { game: { entryId, color: "red" } } },
    { memberId: owner, patch: { mode: "dark" }, extra: true },
  ]) expect((await patch(body)).status).toBe(400);
  expect((await send(PUT, "PUT", { memberId: owner, patch: { mode: "dark" } })).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it("reports a pin to a missing or trashed playthrough as not found", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "NOT_FOUND", code: "P0002" } });
  const response = await patch({ memberId: owner, patch: { game: { entryId, color: "#a46b32" } } });
  expect(response.status).toBe(404);
});

it("requires a session", async () => {
  auth.mockRejectedValue(namedError("UNAUTHORIZED"));
  expect((await GET()).status).toBe(401);
  expect((await patch({ memberId: owner, patch: { mode: "dark" } })).status).toBe(401);
});
