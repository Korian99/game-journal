import { expect, it } from "vitest";
import { emptyRecord, type Offer, type Status } from "../src/lib/types";
import { playedOnPc, reviewSteamHours } from "../src/features/steam-hours/steam-hours";

const entry = (
  id: string,
  hours: number | null,
  fields: { gameId?: string; device?: string; status?: Status } = {},
) => ({
  ...emptyRecord,
  id,
  gameId: "game-" + id,
  title: id,
  status: "completed" as Status,
  device: "PC",
  hours,
  ...fields,
});
const offer = (game: string, appId: string, store = "steam") =>
  ({
    id: game + appId,
    game_id: "game-" + game,
    store,
    url:
      store === "steam"
        ? `https://store.steampowered.com/app/${appId}/`
        : "https://www.nintendo.com/us/store/products/x/",
  }) as Offer;
const titles = (rows: { entry: { title: string } }[]) =>
  rows.map((row) => row.entry.title);

it("separates missing, different and matching hours", () => {
  const review = reviewSteamHours(
    [entry("b", null), entry("a", null), entry("c", 40), entry("d", 57), entry("e", 5)],
    [offer("a", "1"), offer("b", "2"), offer("c", "3"), offer("d", "4"), offer("e", "5")],
    [
      { appId: "1", hours: 10 },
      { appId: "2", hours: 20 },
      { appId: "3", hours: 57.3 },
      { appId: "4", hours: 57.3 },
    ],
  );
  expect(titles(review.missing)).toEqual(["a", "b"]);
  expect(titles(review.different)).toEqual(["c"]);
  expect(review.different[0].steamHours).toBe(57.3);
  expect(review).toMatchObject({ matching: 1, notFound: 1, replayed: [] });
});

it("leaves out other consoles, unplayed games and games without a Steam page", () => {
  const review = reviewSteamHours(
    [
      entry("a", null, { device: "Switch" }),
      entry("b", null, { status: "wishlist" }),
      entry("c", null),
    ],
    [offer("a", "1"), offer("b", "2"), offer("c", "3", "nintendo")],
    ["1", "2", "3"].map((appId) => ({ appId, hours: 9 })),
  );
  expect(review).toEqual({
    missing: [],
    different: [],
    replayed: [],
    matching: 0,
    notFound: 0,
  });
});

it("keeps replayed games apart, even when the other playthrough was on a console", () => {
  const review = reviewSteamHours(
    [entry("a", null), entry("a2", 8, { gameId: "game-a", device: "Switch" })],
    [offer("a", "1")],
    [{ appId: "1", hours: 30 }],
  );
  expect(titles(review.replayed)).toEqual(["a"]);
  expect(review.missing).toEqual([]);
});

it("uses the linked page with the most time", () => {
  const review = reviewSteamHours(
    [entry("a", null)],
    [offer("a", "1"), offer("a", "2")],
    [
      { appId: "1", hours: 0.5 },
      { appId: "2", hours: 12 },
    ],
  );
  expect(review.missing[0].steamHours).toBe(12);
});

it.each([
  ["PC", true],
  ["Steam Deck", true],
  ["Switch; PC", true],
  ["Switch", false],
  ["PS5", false],
  ["PSP", false],
  ["", false],
])("reads %s as played on a PC: %s", (device, expected) => {
  expect(playedOnPc(device)).toBe(expected);
});
