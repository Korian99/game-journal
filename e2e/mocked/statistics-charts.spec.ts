import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

const played = { ...emptyRecord, status: "completed", device: "PC" };
const games = [
  { ...played, id: "20000000-0000-4000-8000-000000000001", title: "Uno", finished: "2026-01-10", rating: 82 },
  { ...played, id: "20000000-0000-4000-8000-000000000002", title: "Dos", finished: "2026-01-20", rating: 95 },
  { ...played, id: "20000000-0000-4000-8000-000000000003", title: "Tres", finished: "2026-09-05", rating: 88, device: "Switch" },
  { ...played, id: "20000000-0000-4000-8000-000000000004", title: "Cuatro", finished: "2025-03-05", rating: 40 },
];

async function open(page: Page, records: typeof games, query = "year=2026") {
  await page.route("**/api/**", (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : [],
    }),
  );
  await page.goto("./?tab=statistics&" + query);
}
const bars = (page: Page, title: string) =>
  page.getByRole("list", { name: title, exact: true }).getByRole("listitem");

test("charts show finished games by month and every review by score", async ({ page }) => {
  await open(page, games);
  await expect(bars(page, "Terminados por mes")).toHaveText([
    "2ene", "0feb", "0mar", "0abr", "0may", "0jun", "0jul", "0ago", "1sep", "0oct", "0nov", "0dic",
  ]);
  await expect(bars(page, "Distribución de reseñas")).toHaveText([
    "1Menos de 60", "060–69", "070–79", "280–89", "190–100",
  ]);
  // One tile per finished game. These have no cover, so each shows its first letter.
  const tiles = (month: number) => bars(page, "Terminados por mes").nth(month).locator(".cover-blank");
  await expect(tiles(0)).toHaveCount(2);
  await expect(tiles(0).first()).toHaveAttribute("data-initial", "U");
  await expect(tiles(1)).toHaveCount(0);
  await expect(tiles(8)).toHaveCount(1);
  await expect(bars(page, "Mejores reseñas")).toHaveText(["95Dos", "88Tres", "82Uno"]);
});

test("a busy month shows four covers and adds up the rest", async ({ page }) => {
  await open(page, Array.from({ length: 7 }, (_, index) => ({
    ...games[0],
    id: `20000000-0000-4000-8000-00000000001${index}`,
    title: "Juego " + index,
  })));
  const january = bars(page, "Terminados por mes").first();
  await expect(january.locator(".cover-blank")).toHaveCount(4);
  await expect(january).toHaveText("+37ene");
});

test("the recap opens beside the title and closes when leaving Estadísticas", async ({ page }) => {
  await open(page, games);
  const create = page.getByRole("button", { name: "Crear resumen", exact: true });
  await create.click();
  await expect(create).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Resumen mensual", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Biblioteca", exact: true }).first().click();
  await page.getByRole("button", { name: "Estadísticas", exact: true }).click();
  await expect(create).toBeVisible();
  await expect(bars(page, "Mejores reseñas")).toHaveCount(3);
});

test("charts follow the year and platform filters", async ({ page }) => {
  await open(page, games, "year=2026&platform=Switch");
  await expect(bars(page, "Terminados por mes").nth(8)).toHaveText("1sep");
  await expect(bars(page, "Terminados por mes").first()).toHaveText("0ene");
  await expect(bars(page, "Distribución de reseñas").first()).toHaveText("0Menos de 60");
  await expect(bars(page, "Distribución de reseñas").nth(3)).toHaveText("180–89");
});

test("charts explain when there is nothing to show", async ({ page }) => {
  await open(page, []);
  await expect(page.getByText("Sin juegos terminados con fecha en esta selección.")).toBeVisible();
  await expect(page.getByText("Sin reseñas en esta selección.")).toBeVisible();
});

for (const width of [360, 1280])
  test(`charts fit the screen at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, games);
    await expect(bars(page, "Distribución de reseñas").first()).toBeVisible();
    const overflow = await page.locator(".stats-chart").evaluateAll((charts) =>
      charts.map((chart) => chart.scrollWidth - chart.clientWidth),
    );
    expect(overflow).toEqual([0, 0]);
  });
