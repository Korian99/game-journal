import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openSettingsModule } from "../support/open-settings-module";

const id = (n: number) => "20000000-0000-4000-8000-" + String(n).padStart(12, "0");

async function mockApp(page: Page, { role = "member" } = {}) {
  // Every game has an impossible date, so Revisar datos lists all of them.
  const records = Array.from({ length: 30 }, (_, i) => ({
    ...emptyRecord,
    id: id(i + 1),
    gameId: id(i + 101),
    title: `Juego ${i + 1}`,
    status: "completed",
    year: 2025,
    started: "32/01/2025",
    device: "PC",
    estimated: "10",
    updated_at: "2026-10-26T12:00:00Z",
  }));
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/backups/drive") return route.fulfill({ status: 503, json: { error: "Drive no responde" } });
    const responses: Record<string, unknown> = {
      "/api/records": { records, member: { display_name: "Fixture", role } },
      "/api/data-checks": { preferences: { review: false, console: false, hours: false }, dismissals: [] },
      "/api/scoring": { entries: [{ score_threshold: 100, meaning: "Perfecto" }] },
      "/api/friends": { friends: [], others: [] },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() },
    };
    return route.fulfill({ json: responses[path] ?? [] });
  });
}

const toggle = (page: Page, title: string) =>
  page.getByRole("heading", { name: title, exact: true, level: 2 }).getByRole("button", { name: title, exact: true });

for (const width of [1280, 390])
  test(`modules start minimized, open on their own and stay as they were left at ${width}px`, async ({ page }) => {
    await mockApp(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=settings");
    await expect(toggle(page, "Papelera")).toBeVisible();
    await expect(page.locator(".settings-module [aria-expanded=true]")).toHaveCount(0);

    await openSettingsModule(page, "Papelera");
    await openSettingsModule(page, "Revisar datos");
    await expect(page.getByText("Podés restaurar las entradas durante 30 días.")).toBeVisible();
    await expect(page.locator(".settings-module [aria-expanded=true]")).toHaveCount(2);

    // A long module scrolls inside itself, and the page does not grow sideways.
    const body = page.locator(".data-checks .settings-module-body");
    expect(await body.evaluate((node) => node.scrollHeight > node.clientHeight * 2)).toBe(true);
    expect((await body.boundingBox())!.height).toBeLessThanOrEqual(520);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await toggle(page, "Papelera").click();
    await page.reload();
    await expect(toggle(page, "Revisar datos")).toHaveAttribute("aria-expanded", "true");
    await expect(toggle(page, "Papelera")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Podés restaurar las entradas durante 30 días.")).toBeHidden();
  });

test("coming back from a game keeps the place inside Revisar datos", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Revisar datos");
  const body = page.locator(".data-checks .settings-module-body");
  const game = page.getByRole("button", { name: "Ver juego Juego 20", exact: true });
  await game.scrollIntoViewIfNeeded();
  const before = await body.evaluate((node) => node.scrollTop);
  expect(before).toBeGreaterThan(300);
  await game.click();
  await expect(page).toHaveURL(/tab=library/);
  await page.goBack();
  // A loading line above the list can shift it slightly.
  await expect.poll(() => body.evaluate((node) => node.scrollTop)).toBeGreaterThan(before - 60);
  await expect(game).toBeInViewport();
});

test("a minimized guide keeps its draft and says it is not saved", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Guía de reseñas");
  await page.getByRole("button", { name: "Editar guía" }).click();
  const meaning = page.getByLabel("Significado 1", { exact: true });
  await meaning.fill("Mi máximo puntaje");
  await toggle(page, "Guía de reseñas").click();
  await expect(meaning).toBeHidden();
  await expect(page.getByText("Sin guardar", { exact: true })).toBeVisible();
  await toggle(page, "Guía de reseñas").click();
  await expect(meaning).toHaveValue("Mi máximo puntaje");
});

test("a Drive problem shows while minimized, and its links open the module", async ({ page }) => {
  await mockApp(page, { role: "admin" });
  await page.goto("./?tab=settings");
  await expect(page.getByText("Requiere atención", { exact: true })).toBeVisible();
  await expect(toggle(page, "Copia en Google Drive")).toHaveAttribute("aria-expanded", "false");
  await page.goto("./?tab=settings&backup=error");
  await expect(toggle(page, "Copia en Google Drive")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("No se pudo conectar Google Drive.")).toBeVisible();
});
