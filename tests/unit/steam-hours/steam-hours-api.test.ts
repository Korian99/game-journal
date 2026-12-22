import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => {
  const { errorResponse } = await import("@/lib/api-errors");
  return { adminAuthorized: auth, apiError: errorResponse };
});
import { GET } from "@/app/api/steam-hours/route";
import { namedError } from "@/lib/api-errors";

const fetchSteam = vi.fn<typeof fetch>();
const read = () => GET(new Request("http://fixture/api/steam-hours"));
beforeEach(() => {
  fetchSteam.mockReset();
  vi.stubGlobal("fetch", fetchSteam);
  vi.stubEnv("STEAM_API_KEY", "fixture-key");
  vi.stubEnv("STEAM_PROFILE_ID", "70000000000000001");
  auth.mockResolvedValue({});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("returns played games in hours and keeps the key out of the address", async () => {
  fetchSteam.mockResolvedValue(
    Response.json({
      response: {
        game_count: 3,
        games: [
          { appid: 620, playtime_forever: 564 },
          { appid: 70, playtime_forever: 2 },
          { appid: 400, playtime_forever: 0 },
        ],
      },
    }),
  );
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({
    games: [
      { appId: "620", hours: 9.4 },
      { appId: "70", hours: 0.1 },
    ],
  });
  const [url, init] = fetchSteam.mock.calls[0];
  expect(String(url)).not.toContain("fixture-key");
  expect(init?.headers).toEqual({ "x-webapi-key": "fixture-key" });
});

it("only answers the administrator", async () => {
  auth.mockRejectedValue(namedError("FORBIDDEN"));
  expect((await read()).status).toBe(403);
  expect(fetchSteam).not.toHaveBeenCalled();
});

it("says when Steam is not configured", async () => {
  vi.stubEnv("STEAM_API_KEY", "");
  const response = await read();
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "NOT_CONFIGURED" });
  expect(fetchSteam).not.toHaveBeenCalled();
});

it.each([
  ["a hidden library", () => Response.json({ response: {} }), 409, "STEAM_PRIVATE"],
  ["a rejected key", () => new Response("", { status: 403 }), 502, "STEAM_KEY"],
  ["an outage", () => new Response("", { status: 500 }), 503, "TEMPORARY"],
  ["an unexpected answer", () => new Response("<html>"), 503, "TEMPORARY"],
])("explains %s", async (_label, answer, status, code) => {
  fetchSteam.mockResolvedValue(answer());
  const response = await read();
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
});

it("reports a failed connection as temporary", async () => {
  fetchSteam.mockRejectedValue(new Error("offline"));
  expect((await read()).status).toBe(503);
});
