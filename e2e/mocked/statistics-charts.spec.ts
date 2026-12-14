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
  const heights = await bars(page, "Terminados por mes")
    .locator(".stats-bar")
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  expect(heights[0]).toBeCloseTo(heights[8] * 2, 0);
  expect(heights[1]).toBe(0);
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
