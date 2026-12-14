import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

const records = Array.from({ length: 30 }, (_, index) => ({
  ...emptyRecord,
  id: `20000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`,
  title: `Juego ${String(index).padStart(2, "0")}`,
  status: index % 2 ? "completed" : "wishlist",
  finished: index % 2 ? "2026-10-01" : "",
}));

async function openLibrary(page: Page) {
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : [],
    }),
  );
  await page.goto("./?tab=library&year=all");
}

const scrollTop = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 700 },
]) {
  test(`opening a game far down the library shows it from the top at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openLibrary(page);
    const open = page
      .getByRole("button", { name: /^(Ver detalles de|Editar rápidamente) Juego/ })
      .filter({ visible: true })
      .last();
    await open.scrollIntoViewIfNeeded();
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(300);
    await open.click();
    await expect(page.locator(".library-notebook-back")).toBeInViewport();
  });

  test(`changing tabs starts at the top at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openLibrary(page);
    await expect(page.getByText("Juego 01").filter({ visible: true }).first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(300);
    await page
      .getByRole("button", { name: /^(Deseos|Lista de deseos)/ })
      .filter({ visible: true })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "Lista de deseos" })).toBeVisible();
    await expect.poll(() => scrollTop(page)).toBe(0);
  });
}
