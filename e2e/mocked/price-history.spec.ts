import { expect, test, type Page } from "@playwright/test";
import { emptyRecord, type Offer } from "../../src/lib/types";

const id = (n: number) => `20000000-0000-4000-8000-00000000000${n}`;
const history = [
  { id: "h3", created_at: "2026-12-11T12:00:00Z", currency: "USD", price: 14.99, discount: 50 },
  { id: "h2", created_at: "2026-10-30T12:00:00Z", currency: "USD", price: 11.99, discount: 60 },
  { id: "h1", created_at: "2026-07-02T12:00:00Z", currency: "USD", price: 29.99, discount: 0 },
  { id: "h0", created_at: "2026-06-01T12:00:00Z", currency: "ARS", price: 5, discount: 0 },
];
const low = (price: number, currency = "USD") => ({ price, currency, created_at: "2026-10-30T12:00:00Z" });

async function open(page: Page, entries: Partial<Offer>[], quotes = history) {
  const records = entries.map((_, i) => ({
    ...emptyRecord, id: id(i), gameId: id(i), title: "Juego " + i, status: "wishlist",
  }));
  const offers = entries.map((entry, i) => ({
    id: "offer-" + i, game_id: id(i), url: "https://store.steampowered.com/app/1", store: "steam", region: "US",
    currency: "USD", price: 14.99, regular_price: 29.99, discount: 50, status: "available",
    checked_at: null, error: null, watched: false, target_price: null, ...entry,
  }));
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({
      json:
        url.pathname === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : url.pathname === "/api/offers"
            ? url.search ? quotes : offers
            : [],
    });
  });
  await page.goto("./?tab=wishlist");
}
const openHistory = async (page: Page) => {
  if (page.viewportSize()!.width <= 760) {
    await page.getByRole("button", { name: "Editar rápidamente Juego 0", exact: true }).click();
    await page.getByRole("button", { name: "Abrir formulario completo", exact: true }).click();
  } else await page.getByRole("button", { name: "Ver detalles de Juego 0", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Historial", exact: true }).click();
};

for (const width of [390, 1280])
  test(`the wishlist shows the lowest recorded price at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [
      { lowest: low(11.99) },
      { lowest: low(14.99) },
      { lowest: low(29.99), price: 29.99, discount: 0 },
      { lowest: low(5, "ARS") },
      { lowest: null },
      {},
    ]);
    const lowest = (n: number) =>
      page.locator(`[data-entry-id="${id(n)}"]:visible .wishlist-lowest`);
    await expect(lowest(0)).toHaveText(/^Mínimo registrado: US\$\s11,99$/);
    await expect(lowest(1)).toHaveText("★ Igual al mínimo registrado");
    // A price that never changed, another currency and no data say nothing.
    for (const n of [2, 3, 4, 5]) await expect(lowest(n)).toHaveCount(0);
  });

for (const width of [390, 1280])
  test(`the price history draws a chart and keeps the list of changes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [{ lowest: low(11.99) }]);
    await openHistory(page);
    const panel = page.locator(".history");
    await expect(panel).toContainText(/Ahora US\$\s14,99/);
    await expect(panel).toContainText(/Mínimo registrado US\$\s11,99 · 30\/10\/2026/);
    await expect(panel.getByRole("img", { name: "Precio desde el 02/07/2026 hasta hoy" })).toBeVisible();
    await panel.scrollIntoViewIfNeeded();
    expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await panel.getByText("Ver los 4 cambios", { exact: true }).click();
    await expect(panel.getByRole("listitem")).toHaveCount(4);
  });

test("a history with one price or none still reads well", async ({ page }) => {
  await open(page, [{ lowest: low(29.99) }], [history[2]]);
  await openHistory(page);
  await expect(page.locator(".history").getByRole("img")).toBeVisible();
  await page.unrouteAll();
  await open(page, [{}], []);
  await openHistory(page);
  await expect(page.locator(".history")).toHaveText("Todavía no hay cambios de precio registrados.");
});
