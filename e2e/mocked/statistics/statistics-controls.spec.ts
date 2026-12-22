import { test, expect } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
test("editor saves adopt canonical dates and preserve statistics URL controls", async ({
  page,
}) => {
  let record = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000001",
    gameId: "30000000-0000-4000-8000-000000000001",
    title: "Stats fixture",
    period: "2026",
    hours: 20,
    estimated: "10 - 15 - 30",
    status: "playing",
    device: "PC; Switch",
    updated_at: "2026-10-21T10:00:00Z",
  };
  let payload: typeof record | undefined;
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/records") {
      if (route.request().method() === "POST") {
        payload = route.request().postDataJSON();
        record = {
          ...record,
          ...payload,
          finished: "2026-10-22",
          updated_at: "2026-10-22T11:00:00Z",
        };
        return route.fulfill({
          json: { id: record.id, gameId: record.gameId, record },
        });
      }
      return route.fulfill({
        json: {
          records: [record],
          member: { display_name: "Fixture", role: "member" },
        },
      });
    }
    return route.fulfill({
      json:
        url.pathname === "/api/notifications"
          ? {
              items: [],
              unreadCount: 0,
              nextCursor: null,
              checkedAt: new Date().toISOString(),
            }
          : url.pathname === "/api/sharing"
            ? { shared: [], members: [], grants: [] }
            : url.pathname === "/api/backups"
              ? {
                  checkedAt: new Date().toISOString(),
                  lastSuccess: null,
                  latest: null,
                }
              : [],
    });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("./?tab=journal&year=all");
  await page
    .getByRole("button", {
      name: "Ver detalles de " + "Stats fixture",
      exact: true,
    })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Estado", { exact: true })
    .selectOption("completed");
  await page
    .getByRole("button", { name: "Guardar entrada", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => payload?.status).toBe("completed");
  expect(payload?.started).toBe("");
  expect(payload?.finished).toBe("");
  // The full editor opens from Histórico; Biblioteca shows the canonical finish date.
  await page.getByRole("link", { name: "Biblioteca", exact: true }).click();
  await expect(
    page
      .locator("table .library-finished")
      .getByText("22/10/2026", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Estadísticas", exact: true }).click();
  await page.getByLabel("Objetivo estimado").selectOption("extras");
  await expect(page).toHaveURL(/estimateTarget=extras/);
  await expect(
    page
      .locator(".stats-metric")
      .filter({ hasText: "Horas estimadas" })
      .locator("strong"),
  ).toHaveText("15 h");
  await expect(
    page.getByRole("cell", { name: "Varias consolas", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Objetivo estimado")).toHaveValue("extras");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/statistics-mobile.png",
    fullPage: true,
  });
});
