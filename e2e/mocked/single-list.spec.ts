import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

async function open(page: Page, url: string) {
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === "/api/records"
          ? {
              records: [
                { ...emptyRecord, id: "20000000-0000-4000-8000-000000000001", title: "Jugado", status: "completed" },
                { ...emptyRecord, id: "20000000-0000-4000-8000-000000000002", title: "Deseado", status: "wishlist" },
                { ...emptyRecord, id: "20000000-0000-4000-8000-000000000003", title: "Próximo", status: "upcoming" },
              ],
              member: { role: "member", display_name: "Fixture" },
            }
          : [],
    }),
  );
  await page.goto(url);
}
const cards = (page: Page) => page.locator(".mobile-games [data-entry-id]");
const rows = (page: Page) => page.locator("table [data-entry-id]");

for (const tab of ["library", "journal", "wishlist", "upcoming"])
  test(`${tab} builds only the list that the screen shows`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `./?tab=${tab}&year=all`);
    await expect(cards(page).first()).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(rows(page).first()).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

test("the page from the server keeps both lists until the screen is known", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "./?ssrHydration&tab=library&year=all");
  await expect(cards(page).first()).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const fixture = window as Window & {
        __journalServerList?: boolean;
        __journalServerTable?: boolean;
        __journalHydrationErrors?: string[];
      };
      return [fixture.__journalServerList, fixture.__journalServerTable, fixture.__journalHydrationErrors];
    }),
  ).toEqual([true, true, []]);
});

test("changing the screen size keeps an unsaved edit in an open game", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await open(page, "./?tab=library&year=all");
  await page.getByRole("button", { name: "Ver detalles de Jugado", exact: true }).click();
  await page.getByRole("tab", { name: "Principal", exact: true }).click();
  const field = page.getByRole("textbox", { name: "¿Lo rejugarías?", exact: true });
  await field.fill("Sin guardar");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(field).toHaveValue("Sin guardar");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(field).toHaveValue("Sin guardar");
});
