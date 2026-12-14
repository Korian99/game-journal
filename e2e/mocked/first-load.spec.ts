import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

const member = { role: "member", display_name: "Fixture" };
const gameId = "30000000-0000-4000-8000-000000000001";
const records = [
  {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000001",
    title: "Juego terminado",
    status: "completed",
    started: "2026-09-01",
    finished: "2026-10-16",
    hours: 1234.5,
    rating: 87,
  },
  {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000002",
    gameId,
    title: "Juego deseado",
    status: "wishlist",
    priority: 1,
  },
  {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000003",
    title: "Juego que viene",
    status: "upcoming",
    release: "2026-12-14",
  },
];
const offers = [
  {
    id: "40000000-0000-4000-8000-000000000001",
    game_id: gameId,
    url: "https://store.steampowered.com/app/620/",
    store: "steam",
    region: "AR",
    currency: "USD",
    price: 14.99,
    regular_price: 29.99,
    discount: 50,
    status: "ok",
    checked_at: "2026-12-14T10:00:00Z",
    last_success_at: "2026-12-14T10:00:00Z",
    error: null,
    watched: true,
    target_price: null,
  },
];

/** The API never answers unless told to, so only the server's data can show. */
async function open(
  page: Page,
  url: string,
  journal: unknown = { records, member, offers },
  answer = false,
) {
  await page.addInitScript(
    (value) => sessionStorage.setItem("fixture-server-journal", JSON.stringify(value)),
    journal,
  );
  await page.route("**/api/**", (route) => {
    if (!answer) return;
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({
      json:
        path === "/api/records"
          ? { records: [{ ...records[0], title: "Título más nuevo" }], member }
          : path === "/api/sharing"
            ? { shared: [], members: [], grants: [] }
            : [],
    });
  });
  await page.goto(url);
}

test("the library shows the server's games before the API answers", async ({ page }) => {
  await open(page, "./?tab=library&year=all");
  await expect(page.getByRole("table").getByText("Juego terminado")).toBeVisible();
  await expect(page.getByText("Todos los años · 1 juego")).toBeVisible();
});

test("the wishlist shows the server's prices before the API answers", async ({ page }) => {
  await open(page, "./?tab=wishlist");
  await expect(page.getByRole("table").getByText("US$ 14,99 USD")).toBeVisible();
  await expect(page.getByText("Sin precio", { exact: true }).filter({ visible: true })).toHaveCount(0);
});

test("the API still replaces the server's games with newer ones", async ({ page }) => {
  await open(page, "./?tab=library&year=all", { records, member, offers }, true);
  await expect(page.getByRole("table").getByText("Título más nuevo")).toBeVisible();
  await expect(page.getByText("Juego terminado")).toHaveCount(0);
});

test("without server data the page loads from the API as before", async ({ page }) => {
  await open(page, "./?tab=library&year=all", null, true);
  await expect(page.getByRole("table").getByText("Título más nuevo")).toBeVisible();
});

test("an empty journal stays empty while it refreshes", async ({ page }) => {
  await open(page, "./?tab=library&year=all", { records: [], member, offers: [] });
  await expect(page.getByText("Cargando", { exact: false })).toHaveCount(0);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 900 },
])
  for (const tab of ["library", "journal", "wishlist", "upcoming", "statistics", "settings"])
    test(`${tab} hydrates the server's data without differences at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await open(page, `./?ssrHydration&tab=${tab}&year=all`);
      await expect(page.locator(".notebook-app")).toBeVisible();
      await page.waitForTimeout(300);
      expect(
        await page.evaluate(
          () => (window as Window & { __journalHydrationErrors?: string[] }).__journalHydrationErrors,
        ),
      ).toEqual([]);
    });

test("a shared link to a game hydrates its details", async ({ page }) => {
  await open(page, `./?ssrHydration&tab=library&year=all&detail=${records[0].id}`);
  await expect(page.locator(".notebook-app")).toBeVisible();
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(
      () => (window as Window & { __journalHydrationErrors?: string[] }).__journalHydrationErrors,
    ),
  ).toEqual([]);
});
