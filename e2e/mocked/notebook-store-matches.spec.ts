import { expect, test, type Page } from "@playwright/test";
import type { JournalEntry } from "../../src/lib/journal/journal-types";
import { emptyRecord } from "../../src/lib/types";
import { tmpdir } from "node:os";
import { join } from "node:path";

const notebook = (page: Page) =>
  page
    .getByRole("complementary", { name: "Cuaderno" })
    .or(page.getByRole("dialog", { name: "Cuaderno" }));

const steamUrl = "https://store.steampowered.com/app/1030300/";
const nintendoUrl = "https://www.nintendo.com/es-ar/store/products/hytale/";

const storeGames: Record<string, Record<string, { title: string; url: string }[]>> = {
  steam: {
    "Hollow Knight: Silksong": [{ title: "Hollow Knight: Silksong™", url: steamUrl }],
    Hytale: [{ title: "Hytale", url: "https://store.steampowered.com/app/2/" }],
    Hades: [{ title: "Hades II", url: "https://store.steampowered.com/app/3/" }],
  },
  nintendo: {
    Hytale: [{ title: "HYTALE", url: nintendoUrl }],
  },
};

async function mockApp(page: Page, content: string) {
  const searches: string[] = [];
  const previews: unknown[] = [];
  const records: JournalEntry[] = [
    {
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000001",
      gameId: "30000000-0000-4000-8000-000000000001",
      title: "Hades II",
      status: "playing",
      updated_at: "2026-11-11T10:00:00Z",
    },
  ];
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/api/store-search") {
      const store = url.searchParams.get("store") ?? "steam";
      const term = url.searchParams.get("q") ?? "";
      searches.push(`${store}:${term}`);
      return route.fulfill({
        json: {
          results: (storeGames[store][term] ?? []).map((game, index) => ({
            store,
            id: String(index + 1),
            ...game,
          })),
        },
      });
    }
    if (path === "/api/store-preview") {
      const body = request.postDataJSON() as { url: string };
      previews.push(body);
      return route.fulfill({
        json: {
          url: body.url,
          store: "steam",
          region: "AR",
          checkedAt: "2026-12-16T12:00:00Z",
          fields: { title: "Hollow Knight: Silksong", platforms: "PC" },
          quote: { status: "upcoming", price: null, regular: null, currency: null, discount: 0 },
        },
      });
    }
    const responses: Record<string, unknown> = {
      "/api/notebook": { content },
      "/api/records": {
        records,
        member: { display_name: "Fixture", role: "member" },
      },
      "/api/notifications": {
        items: [],
        unreadCount: 0,
        nextCursor: null,
        checkedAt: new Date().toISOString(),
      },
      "/api/sharing": { shared: [], members: [], grants: [] },
      "/api/backups": {
        checkedAt: new Date().toISOString(),
        latest: null,
        lastSuccess: null,
      },
    };
    return route.fulfill({ json: responses[path] ?? [] });
  });
  return { searches, previews };
}

const notes = [
  "Hades II",
  "Hollow Knight: Silksong - Gamescom",
  "Hytale",
  "Hades",
  "Juego de pájaros",
].join("\n");

for (const [name, width] of [
  ["desktop", 1280],
  ["phone", 390],
] as const) {
  test(`opening the notebook offers the store pages of noted games (${name})`, async ({
    page,
  }) => {
    const state = await mockApp(page, notes);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library");
    await page.getByRole("button", { name: "Abrir cuaderno", exact: true }).click();
    const panel = notebook(page);

    await expect(
      panel.getByRole("button", {
        name: "Ya está en Steam: agregar «Hollow Knight: Silksong»",
      }),
    ).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Ya está en Steam: agregar «Hytale»" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Ya está en Nintendo: agregar «Hytale»" }),
    ).toBeVisible();
    // Only an exact name counts, and games in the journal are not searched.
    await expect(
      panel.getByRole("button", { name: "Buscar «Hades» en Steam o Nintendo" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("button", {
        name: "Buscar «Juego de pájaros» en Steam o Nintendo",
      }),
    ).toBeVisible();
    expect(state.searches.some((search) => search.endsWith(":Hades II"))).toBe(false);
    expect(state.searches).toHaveLength(8);
    await page.screenshot({
      path: join(tmpdir(), `notebook-store-matches-${name}.png`),
      animations: "disabled",
    });

    // Reopening does not search again.
    await panel.getByRole("button", { name: "Cerrar", exact: true }).click();
    await page.getByRole("button", { name: "Abrir cuaderno", exact: true }).click();
    await expect(
      panel.getByRole("button", { name: "Ya está en Nintendo: agregar «Hytale»" }),
    ).toBeVisible();
    expect(state.searches).toHaveLength(8);

    await panel
      .getByRole("button", {
        name: "Ya está en Steam: agregar «Hollow Knight: Silksong»",
      })
      .click();
    await expect(
      page.getByRole("heading", { name: "Hollow Knight: Silksong", exact: true }),
    ).toBeVisible();
    expect(state.previews).toEqual([{ url: steamUrl }]);
    await expect(
      page
        .getByRole("group", { name: "Agregar a" })
        .getByRole("button", { name: "Próximos", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });
}

test("a long line keeps one button beside it", async ({ page }) => {
  await mockApp(page, "Hytale - lo vi en la Summer Game Fest, parece buenísimo");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?tab=library");
  await page.getByRole("button", { name: "Abrir cuaderno", exact: true }).click();
  const panel = notebook(page);
  const compact = panel.getByRole("button", {
    name: "Ya está en Steam y Nintendo: buscar «Hytale»",
  });
  await expect(compact).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Ya está en Steam: agregar «Hytale»" }),
  ).toBeHidden();
  const box = await compact.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
});
