import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";

const memberId = "10000000-0000-4000-8000-000000000001";
const friendId = "10000000-0000-4000-8000-000000000003";
const uuid = (prefix: number, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const scores: [string, number | null][] = [
  ["Hades II", 91], ["Celeste", 91], ["Astro Bot", 91], ["Portal 2", 91], ["Tetris Effect", 91],
  ["Final Fantasy VI", 97], ["Metroid Dread", 95], ["Silksong", 93], ["Animal Well", 92],
  ["Balatro", 90], ["Pikmin 4", 88], ["Tunic", 85], ["Starfield", 60], ["Pentiment", null],
];
const records = scores.map(([title, rating], n) => ({
  ...emptyRecord,
  id: uuid(2, n + 1),
  gameId: uuid(3, n + 1),
  title,
  rating,
  status: "completed",
  period: "2026",
}));
// Nan's games: Pikmin 4 is also in this journal, the rest are not.
const friendScores = [["Hades II", 90], ["Cocoon", 90], ["Sea of Stars", 92], ["Gris", 85], ["Pikmin 4", 85]].map(
  ([title, rating]) => ({ friendId, title, rating }),
);
const post = (n: number, title: string, rating: number, mine = false) => ({
  kind: "review", id: uuid(4, n), at: new Date(Date.now() - n * 60_000).toISOString(),
  friendId: mine ? memberId : friendId, friend: mine ? "Mateo" : "Nan", mine,
  title, cover: null, status: "completed", rating, reason: null, comments: null,
});

async function openApp(page: Page, address: string) {
  const now = new Date().toISOString();
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    const responses: Record<string, unknown> = {
      "/api/records": { records, member: { id: memberId, display_name: "Mateo", role: "member" } },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: now },
      "/api/backups": { checkedAt: now, latest: null, lastSuccess: null },
      "/api/appearance": { memberId, preferences: null },
      "/api/friends": { friends: [{ id: friendId, name: "Nan", show_reviews: true, show_sessions: true, show_details: true }], others: [] },
      "/api/friends/feed": { items: [post(1, "Hades II", 90), post(2, "Celeste", 91, true)], nextBefore: null },
      "/api/friends/scores": { scores: friendScores },
    };
    return route.fulfill({ json: responses[pathname] ?? [] });
  });
  await page.goto(address);
}
const similar = (page: Page) => page.locator(".similar-reviews");
const group = (page: Page, name: string) => similar(page).getByRole("region", { name }).getByRole("listitem").getByRole("button");
const labels = (page: Page, name: string) =>
  group(page, name).evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label")));
const gamePage = (n: number) => `./?tab=library&year=all&detail=${uuid(2, n)}`;

test("a game's page shows the games scored close to it", async ({ page }) => {
  await openApp(page, gamePage(1));
  await expect(similar(page)).toBeVisible();
  expect(await labels(page, "Más alto")).toEqual(["Metroid Dread, 95/100", "Silksong, 93/100", "Animal Well, 92/100"]);
  expect(await labels(page, "Más bajo")).toEqual(["Balatro, 90/100", "Pikmin 4, 88/100", "Tunic, 85/100"]);
  await expect(group(page, "Mismo puntaje")).toHaveCount(3);
  await similar(page).getByRole("button", { name: "Ver los 4" }).click();
  await expect(group(page, "Mismo puntaje")).toHaveCount(4);

  await group(page, "Más bajo").first().click();
  await expect(page.getByRole("region", { name: "Detalle del juego" })).toContainText("Balatro");
  // Five games have a 91, so the closest three above a 90 are among them.
  expect(await labels(page, "Más alto")).toEqual(["Astro Bot, 91/100", "Celeste, 91/100", "Hades II, 91/100"]);
});

test("the list follows the score while it is typed, before the review exists", async ({ page }) => {
  await openApp(page, gamePage(14));
  await expect(page.getByRole("region", { name: "Detalle del juego" })).toContainText("Pentiment");
  await expect(similar(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Editar Reseña de Pentiment" }).click();
  await expect(similar(page)).toHaveCount(0);
  await page.locator("[data-inline-input]").fill("88");
  await expect(group(page, "Mismo puntaje")).toHaveText(["88Pikmin 4"]);
  await page.locator("[data-inline-input]").fill("96");
  expect(await labels(page, "Más alto")).toEqual(["Final Fantasy VI, 97/100"]);
  await page.keyboard.press("Escape");
  await expect(similar(page)).toHaveCount(0);
});

test("on a phone it starts closed and opens to compare a score", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, gamePage(1));
  const toggle = similar(page).getByRole("button", { name: "Reseñas similares" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(group(page, "Más alto")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("a friend's review shows their similar ones, the games you played first", async ({ page }) => {
  await openApp(page, "./?tab=friends");
  const friend = page.locator(".friend-post").first();
  const toggle = friend.getByRole("button", { name: "Sus reseñas similares" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(friend.getByRole("region", { name: "Más alto" })).toContainText("Sea of Stars");
  await expect(friend.getByRole("region", { name: "Mismo puntaje" }).getByRole("listitem")).toHaveText(["90Cocoon"]);
  await expect(friend.getByRole("region", { name: "Más bajo" }).getByRole("listitem")).toHaveText(["85Pikmin 4", "85Gris"]);
  // Only a game of your journal has a page to open.
  await expect(friend.locator("button.similar-reviews-game")).toHaveCount(1);

  // Your own post compares with your games, without the game itself.
  const mine = page.locator(".friend-post").nth(1);
  await mine.getByRole("button", { name: "Tus reseñas similares" }).click();
  await expect(mine.getByRole("button", { name: "Hades II, 91/100" })).toBeVisible();
  await expect(mine.getByRole("button", { name: "Celeste, 91/100" })).toHaveCount(0);
  await friend.getByRole("button", { name: "Pikmin 4, 85/100" }).click();
  await expect(page.getByRole("region", { name: "Detalle del juego" })).toContainText("Pikmin 4");
});
