import { expect, test, type Page } from "@playwright/test";
import type { JournalEntry } from "../../src/lib/journal/journal-types";
import { emptyRecord } from "../../src/lib/types";
import { openFullGame } from "./open-full-game";

const entryId = "20000000-0000-4000-8000-000000000001";
const game: JournalEntry = {
  ...emptyRecord,
  id: entryId,
  gameId: "30000000-0000-4000-8000-000000000001",
  title: "Hollow Knight: Silksong",
  status: "playing",
  platforms: "Switch 2",
  period: "2026",
  started: "2026-12-02",
  hours: 14,
  updated_at: "2026-12-16T10:00:00Z",
};

async function mockApp(page: Page, records: JournalEntry[] = [game]) {
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const responses: Record<string, unknown> = {
      "/api/records": { records, member: { display_name: "Mateo", role: "member" } },
      "/api/sessions": { sessions: [] },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() },
      "/api/sharing": { shared: [], members: [], grants: [] },
      "/api/backups": { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: responses[url.pathname] ?? [] });
  });
}

const selected = (page: Page) =>
  page.getByRole("tablist", { name: "Secciones del juego" }).getByRole("tab", { selected: true });

test("the corners at the foot of the game page turn pages forward and back", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  await expect(selected(page)).toHaveText("Resumen");
  await expect(page.getByRole("button", { name: /Volver a la página anterior/ })).toHaveCount(0);

  const next = page.getByRole("button", { name: "Pasar a la página siguiente: Sesiones" });
  await next.click();
  await expect(selected(page)).toHaveText("Sesiones");
  // The turning leaf is a hidden copy that goes away by itself.
  await expect(page.locator(".page-turn")).toHaveCount(1);
  await expect(page.locator(".page-turn")).toHaveAttribute("aria-hidden", "true");
  await expect(page.locator(".page-turn")).toHaveCount(0);

  await page.getByRole("button", { name: "Pasar a la página siguiente: Principal" }).click();
  await page.getByRole("button", { name: "Pasar a la página siguiente: Más" }).click();
  await expect(selected(page)).toHaveText("Más");
  await expect(page.getByRole("button", { name: /Pasar a la página siguiente/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Volver a la página anterior: Principal" }).click();
  await expect(selected(page)).toHaveText("Principal");
  await expect(page.locator(".page-turn")).toHaveCount(0);
});

test("the next-page corner sits at the bottom right and curls more on hover", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  const book = await page.locator(".notebook-book-editor").boundingBox();
  const next = page.getByRole("button", { name: /Pasar a la página siguiente/ });
  const before = await next.boundingBox();
  expect(Math.abs(before!.x + before!.width - (book!.x + book!.width))).toBeLessThan(1.5);
  expect(Math.abs(before!.y + before!.height - (book!.y + book!.height))).toBeLessThan(1.5);
  await next.hover();
  await expect.poll(async () => (await next.boundingBox())!.width).toBeGreaterThan(before!.width + 10);
});

test("tabs and corners change page at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  await page.getByRole("tab", { name: "Principal", exact: true }).click();
  await expect(selected(page)).toHaveText("Principal");
  await expect(page.locator(".page-turn")).toHaveCount(0);
});

test("the full form has no page turn or corners", async ({ page }) => {
  await mockApp(page, [{ ...game, status: "wishlist" }]);
  await page.goto("./?tab=wishlist");
  await openFullGame(page, "Hollow Knight: Silksong");
  await page.getByRole("tab", { name: "Más", exact: true }).click();
  await expect(page.locator(".page-turn")).toHaveCount(0);
  await expect(page.locator(".page-corner")).toHaveCount(0);
});

test("the game page keeps one size on every tab and scrolls inside", async ({ page }) => {
  await page.clock.install();
  await mockApp(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  await expect(selected(page)).toHaveText("Resumen");
  const book = page.locator(".notebook-book-editor");
  // The page reaches the bottom of the screen and the screen itself doesn't scroll.
  await expect.poll(async () => {
    const box = (await book.boundingBox())!;
    return Math.round(800 - (box.y + box.height));
  }).toBeLessThanOrEqual(40);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  await expect(page.getByRole("heading", { name: "Biblioteca", exact: true })).toBeHidden();
  // Back, the guide, the menu and the tabs sit in a header above the sheet, not on it.
  const bar = page.locator(".game-page-bar");
  await expect(bar.getByRole("button", { name: "← Biblioteca" })).toBeVisible();
  await expect(bar.getByRole("tablist", { name: "Secciones del juego" })).toBeVisible();
  await expect(book.getByRole("tablist")).toHaveCount(0);
  await expect(book.getByRole("button", { name: "← Biblioteca" })).toHaveCount(0);
  const before = (await book.boundingBox())!.height;

  const summary = page.getByRole("tabpanel", { name: "Resumen" });
  expect(await summary.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await summary.evaluate((node) => (node.scrollTop = 200));

  // Sesiones is short, Resumen is long: the page doesn't change size during or after the peel.
  await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
  await page.clock.runFor(700);
  await expect(page.locator(".page-turn")).toHaveCount(1);
  expect(Math.abs((await book.boundingBox())!.height - before)).toBeLessThan(1);
  await page.clock.runFor(1500);
  await expect(page.locator(".page-turn")).toHaveCount(0);
  expect(Math.abs((await book.boundingBox())!.height - before)).toBeLessThan(1);

  // Going back to the list shows its heading again.
  await page.getByRole("button", { name: "← Biblioteca" }).click();
  await expect(page.getByRole("heading", { name: "Biblioteca", exact: true })).toBeVisible();
});
