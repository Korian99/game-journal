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

test("while a score is typed, a ruler takes the place of the list", async ({ page }) => {
  await openApp(page, gamePage(14));
  await expect(page.getByRole("region", { name: "Detalle del juego" })).toContainText("Pentiment");
  await expect(similar(page)).toHaveCount(0);
  const ruler = page.getByRole("group", { name: "Tus juegos con puntajes cercanos" });
  await page.getByRole("button", { name: "Editar Reseña de Pentiment" }).click();
  await expect(ruler).toHaveCount(0);
  const input = page.locator("[data-inline-input]");
  await input.fill("91");
  await expect(ruler.locator(".is-current")).toHaveAccessibleName("Poner 91");
  await expect(ruler).toContainText("5 juegos con 91");
  // It keeps its place while the field is empty.
  await input.fill("");
  await expect(ruler).toContainText("5 juegos con 91");

  // Pressing a number of the ruler types it.
  await ruler.getByRole("button", { name: "Poner 90" }).click();
  await expect(input).toHaveValue("90");
  await expect(input).toBeFocused();
  await expect(ruler).toContainText("1 juego con 90: Balatro");
  await input.fill("89");
  await expect(ruler).toContainText("Todavía no tenés juegos con 89");
  await page.keyboard.press("Escape");
  await expect(ruler).toHaveCount(0);
});

test("the ruler opens beside a score edited in the list", async ({ page }) => {
  await openApp(page, "./?tab=library&year=all");
  const ruler = page.getByRole("group", { name: "Tus juegos con puntajes cercanos" });
  for (const [width, title] of [[1280, "Hades II"], [800, "Hades II"], [1280, "Starfield"]] as const) {
    await page.setViewportSize({ width, height: 900 });
    const place = `${title} at ${width}`;
    const card = page.locator(".library-table .game-entry-group").filter({ hasText: title });
    await card.getByRole("button", { name: `Editar Reseña de ${title}` }).click();
    await expect(ruler, place).toBeInViewport({ ratio: 1 });
    // It never covers the score or its buttons, and the next card never covers it.
    await card.getByRole("button", { name: "Guardar celda" }).click({ trial: true });
    await card.locator(".review-mark").click({ trial: true });
    // The game itself is not compared, and nothing changed yet, so this must not close the editor.
    const input = card.getByRole("spinbutton", { name: "Reseña" });
    const next = title === "Hades II" ? "90" : "61";
    await ruler.getByRole("button", { name: `Poner ${next}` }).click();
    await expect(input, place).toHaveValue(next);
    await page.keyboard.press("Escape");
    await expect(ruler).toHaveCount(0);
  }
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

test("a friend's review opens a floating ruler with theirs", async ({ page }) => {
  await openApp(page, "./?tab=friends");
  const friend = page.locator(".friend-post").first();
  const mine = page.locator(".friend-post").nth(1);
  const toggle = friend.getByRole("button", { name: "Sus reseñas similares" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  // Measured from the post itself, since notices above both can still be loading.
  const top = () =>
    mine.evaluate((node: HTMLElement) => node.offsetTop - (node.previousElementSibling as HTMLElement).offsetTop);
  const before = await top();
  await toggle.click();
  const ruler = friend.getByRole("group", { name: "Sus reseñas similares" });
  await expect(ruler).toBeInViewport({ ratio: 1 });
  // It floats: the posts below stay where they were.
  expect(await top()).toBe(before);
  // It opens at the review's score, without the game itself.
  await expect(ruler.locator(".is-current")).toHaveAccessibleName("Ver 90");
  await expect(ruler).toContainText("1 juego con 90: Cocoon");
  await ruler.getByRole("button", { name: "Ver 87" }).click();
  await expect(ruler).toContainText("Ningún otro juego con 87");
  await ruler.getByRole("button", { name: "Ver 85" }).click();
  // The games you played come first, and only they have a page to open.
  await expect(ruler).toContainText("2 juegos con 85: Pikmin 4, Gris");
  await expect(ruler.getByRole("button", { name: "Gris" })).toHaveCount(0);

  // Pressing outside or Escape closes it.
  await page.keyboard.press("Escape");
  await expect(ruler).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(ruler).toBeVisible();
  await friend.getByRole("heading", { name: "Hades II" }).click();
  await expect(ruler).toHaveCount(0);

  // Your own post compares with your games.
  await mine.getByRole("button", { name: "Tus reseñas similares" }).click();
  await expect(mine.getByRole("group")).toContainText("4 juegos con 91: Astro Bot, Hades II, Portal 2, Tetris Effect");
  await mine.getByRole("button", { name: "Hades II" }).click();
  await expect(page.getByRole("region", { name: "Detalle del juego" })).toContainText("Hades II");
});

test("what the ruler of a review says follows the score in the middle", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, "./?tab=friends");
  const mine = page.locator(".friend-post").nth(1);
  await mine.getByRole("button", { name: "Tus reseñas similares" }).click();
  const ruler = mine.getByRole("group");
  await expect(ruler).toContainText("4 juegos con 91");
  // Like a swipe, which presses nothing.
  await ruler.locator(".score-ruler-window").evaluate((node) => node.scrollBy({ left: -3 * 62, behavior: "instant" }));
  await expect(ruler).toContainText("1 juego con 88: Pikmin 4");
  await expect(ruler.locator(".is-current")).toHaveAccessibleName("Ver 88");
  const [middle, box] = await Promise.all([ruler.locator(".is-current").boundingBox(), ruler.boundingBox()]);
  expect(Math.abs(middle!.x + middle!.width / 2 - (box!.x + box!.width / 2))).toBeLessThan(2);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("the ruler also opens when scoring in Histórico", async ({ page }) => {
  const ruler = page.getByRole("group", { name: "Tus juegos con puntajes cercanos" });
  await openApp(page, "./?tab=journal&year=all");
  const card = page.locator(".journal-table .game-entry-group").filter({ hasText: "Hades II" });
  // The score is both a mark and a line of the review.
  for (const trigger of await card.getByRole("button", { name: "Editar Reseña de Hades II" }).all()) {
    await trigger.click();
    await expect(ruler).toBeInViewport({ ratio: 1 });
    await ruler.getByRole("button", { name: "Poner 90" }).click();
    await expect(card.getByRole("spinbutton", { name: "Reseña" })).toHaveValue("90");
    await expect(ruler).toContainText("1 juego con 90: Balatro");
    await page.keyboard.press("Escape");
    await expect(ruler).toHaveCount(0);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Editar rápidamente Hades II" }).click();
  await expect(ruler).toHaveCount(0);
  await page.getByLabel("Reseña / 100").fill("88");
  await expect(ruler).toContainText("1 juego con 88: Pikmin 4");
  await ruler.getByRole("button", { name: "Poner 90" }).click();
  await expect(page.getByLabel("Reseña / 100")).toHaveValue("90");
});

test("pressing the score in the middle again goes through its games like cards", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openApp(page, "./?tab=friends");
  const mine = page.locator(".friend-post").nth(1);
  await mine.getByRole("button", { name: "Tus reseñas similares" }).click();
  const browsing = mine.getByRole("group");
  const names = "Astro Bot, Hades II, Portal 2, Tetris Effect".split(", ");
  // Four games: one more than the covers that fit, and then the first one again.
  for (let turn = 0; turn <= names.length; turn++) {
    const order = [...names.slice(turn % 4), ...names.slice(0, turn % 4)];
    await expect(browsing).toContainText(`4 juegos con 91: ${order.join(", ")}`);
    await expect(browsing.locator(".is-current [data-front] .cover-blank")).toHaveAttribute("data-initial", order[0][0]);
    await browsing.getByRole("button", { name: "Ver 91" }).click();
  }
  // Another score is only brought to the middle, and a lone game has nothing to shuffle.
  await browsing.getByRole("button", { name: "Ver 90" }).click();
  await expect(browsing).toContainText("1 juego con 90: Balatro");
  await browsing.getByRole("button", { name: "Ver 90" }).click();
  await expect(browsing).toContainText("1 juego con 90: Balatro");
  await expect(browsing.locator(".is-sent-back")).toHaveCount(1);

  // The same while scoring, without touching the score.
  await openApp(page, gamePage(14));
  await page.getByRole("button", { name: "Editar Reseña de Pentiment" }).click();
  const input = page.locator("[data-inline-input]");
  await input.fill("90");
  const scoring = page.getByRole("group", { name: "Tus juegos con puntajes cercanos" });
  await scoring.getByRole("button", { name: "Poner 91" }).click();
  await expect(scoring).toContainText("5 juegos con 91: Astro Bot, Celeste, Hades II");
  await scoring.getByRole("button", { name: "Poner 91" }).click();
  await expect(scoring).toContainText("5 juegos con 91: Celeste, Hades II, Portal 2, Tetris Effect, Astro Bot");
  await expect(input).toHaveValue("91");
});
