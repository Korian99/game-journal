import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

const initialRecords = Array.from({ length: 30 }, (_, index) => ({
  ...emptyRecord,
  id: `20000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`,
  title: `Juego ${String(index).padStart(2, "0")}`,
  status: index % 2 ? "completed" : "wishlist",
  finished: index % 2 ? "2026-10-01" : "",
  updated_at: "2026-10-21T10:00:00Z",
}));

async function openLibrary(page: Page) {
  let records = initialRecords;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === "/api/records" && method === "DELETE") {
      const { id } = route.request().postDataJSON() as { id: string };
      records = records.filter((record) => record.id !== id);
      return route.fulfill({ json: { ok: true } });
    }
    if (path === "/api/records" && method === "POST") {
      const input = route.request().postDataJSON() as (typeof records)[number];
      const record = { ...input, updated_at: "2026-10-21T10:01:00Z" };
      records = records.map((current) => (current.id === record.id ? record : current));
      return route.fulfill({ json: { id: record.id, gameId: record.id, record } });
    }
    return route.fulfill({
      json:
        path === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : path === "/api/sharing"
            ? { shared: [], members: [], grants: [] }
            : path === "/api/notifications"
              ? { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() }
              : path === "/api/backups"
                ? { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null }
                : path === "/api/backups/drive"
                  ? {
                      configured: false,
                      connected: false,
                      state: "disconnected",
                      folderId: null,
                      errorCode: null,
                      recoveryVerifiedAt: null,
                      latest: null,
                      lastSuccess: null,
                      checkedAt: new Date().toISOString(),
                    }
                  : [],
    });
  });
  await page.goto("./?tab=library&year=all");
  // Late warnings above the list would move it while it is being measured.
  await page.waitForLoadState("networkidle");
}

/** Opens a game from the middle of the list and returns where the list was. */
async function openFromTheMiddle(page: Page) {
  const buttons = page
    .getByRole("button", { name: /^(Ver detalles de|Editar rápidamente) Juego/ })
    .filter({ visible: true });
  await expect(buttons).toHaveCount(15);
  const button = buttons.nth(10);
  await button.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const position = await scrollTop(page);
  expect(position).toBeGreaterThan(200);
  await button.click();
  await expect(page.locator(".library-notebook-back")).toBeInViewport();
  expect(await scrollTop(page)).not.toBe(position);
  return position;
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

  test(`going back keeps the place in the list at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openLibrary(page);
    const position = await openFromTheMiddle(page);
    await page.locator(".library-notebook-back").click();
    await expect.poll(() => scrollTop(page)).toBe(position);
  });

  test(`going back after an edit keeps the place in the list at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openLibrary(page);
    const position = await openFromTheMiddle(page);
    const hours = page.getByRole("button", { name: /^Editar Hs\. jugadas de/ }).filter({ visible: true });
    await hours.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("spinbutton", { name: "Hs. jugadas", exact: true }).fill("12");
    await page.keyboard.press("Enter");
    await expect(hours).toContainText("12");
    await page.locator(".library-notebook-back").click();
    await expect.poll(() => scrollTop(page)).toBe(position);
  });

  test(`deleting keeps the place in the list at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openLibrary(page);
    const position = await openFromTheMiddle(page);
    await page.getByRole("button", { name: "Opciones del juego" }).click();
    await page.getByRole("button", { name: "Eliminar entrada", exact: true }).click();
    await page.getByRole("button", { name: "Confirmar eliminación", exact: true }).click();
    await expect(page.locator(".library-notebook-back")).toHaveCount(0);
    await expect(page.getByText("La partida ya no está disponible.")).toHaveCount(0);
    await page.waitForTimeout(500);
    // The undo message takes some space above the list.
    expect(Math.abs((await scrollTop(page)) - position)).toBeLessThanOrEqual(150);
  });
}
