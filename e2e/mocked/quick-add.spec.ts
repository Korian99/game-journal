import { expect, test, type Page } from "@playwright/test";
import type { JournalEntry } from "../../src/lib/journal/journal-types";
import { emptyRecord } from "../../src/lib/types";

const url = "https://store.steampowered.com/app/620/";

async function pickGame(
  page: Page,
  fields: { release?: string; year?: number } = {},
  existing: JournalEntry[] = [],
) {
  const saves: Record<string, unknown>[] = [];
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records" && route.request().method() === "POST") {
      const input = route.request().postDataJSON();
      saves.push(input);
      const record = {
        ...emptyRecord,
        ...input,
        id: "20000000-0000-4000-8000-000000000001",
        gameId: "30000000-0000-4000-8000-000000000001",
      };
      return route.fulfill({
        json: { id: record.id, gameId: record.gameId, record },
      });
    }
    const responses: Record<string, unknown> = {
      "/api/store-search": {
        results: [
          { store: "steam", title: "Portal 2", id: "620", url, platform: "PC" },
        ],
      },
      "/api/store-preview": {
        url,
        store: "steam",
        region: "AR",
        checkedAt: "2026-12-15T12:00:00Z",
        fields: { title: "Portal 2", platforms: "PC", ...fields },
        quote: {
          status: "available",
          price: 2,
          regular: 10,
          currency: "USD",
          discount: 80,
        },
      },
      "/api/records": {
        records: existing,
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
  await page.goto("./?tab=wishlist");
  await page.getByRole("button", { name: /^Agregar( juego)?$/ }).click();
  await page.getByLabel("Buscar por título en Steam").fill("portal");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await page.getByRole("button", { name: "Portal 2" }).click();
  await expect(
    page.getByRole("heading", { name: "Portal 2", exact: true }),
  ).toBeVisible();
  return saves;
}

const destination = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Agregar a" })
    .getByRole("button", { name, exact: true });

test("a released game asks only for the Lista de deseos data", async ({
  page,
}) => {
  const saves = await pickGame(page, { release: "2011-04-18", year: 2011 });
  await expect(destination(page, "Lista de deseos")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByLabel("Hype")).toHaveCount(0);
  await expect(page.getByLabel("Precisión del lanzamiento")).toHaveCount(0);
  await page.getByLabel("Prioridad").fill("2");
  await page.getByRole("dialog").getByLabel("Acceso").selectOption("En familia");
  await page.getByLabel("Hs. estimadas").fill("8");
  await expect(
    page.getByRole("link", { name: "Ver en HowLongToBeat" }),
  ).toHaveAttribute("href", "https://howlongtobeat.com/?q=Portal%202");
  await page.getByRole("button", { name: "Guardar en Lista de deseos" }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({
    title: "Portal 2",
    status: "wishlist",
    release: "2011-04-18",
    ownership: "En familia",
    estimated: "8",
    pages: [url],
  });
  expect(String(saves[0].priority)).toBe("2");
});

test("a future game asks only for the Próximos data", async ({ page }) => {
  const saves = await pickGame(page, { release: "2199-01-01", year: 2199 });
  await expect(page.getByLabel("Fecha de lanzamiento")).toHaveValue(
    "2199-01-01",
  );
  await expect(page.getByLabel("Prioridad")).toHaveCount(0);
  await page.getByLabel("Hype").selectOption("Alto");
  await page.getByRole("button", { name: "Guardar en Próximos" }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({
    status: "upcoming",
    release: "2199-01-01",
    hype: "Alto",
  });
});

test("a game without a store date goes to Próximos as Fecha desconocida", async ({
  page,
}) => {
  const saves = await pickGame(page);
  await expect(page.getByLabel("Precisión del lanzamiento")).toHaveValue(
    "unknown-date",
  );
  await expect(
    page.getByText("Lanzamiento según la tienda: Fecha desconocida"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Guardar en Próximos" }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({ status: "upcoming", release: "unknown" });
});

test("a wrong store date can be corrected and the list switched on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const saves = await pickGame(page, { release: "2011-04-18", year: 2011 });
  await destination(page, "Próximos").click();
  const date = page.getByLabel("Fecha de lanzamiento");
  // An incomplete date stops the save and a past one keeps the chosen list.
  await date.fill("");
  await page.getByRole("button", { name: "Guardar en Próximos" }).click();
  await expect(page.getByRole("alert")).toContainText("Completá la fecha");
  expect(saves).toHaveLength(0);
  await date.fill("2012-01-01");
  await expect(destination(page, "Próximos")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await date.fill("2199-02-03");
  await page.getByRole("button", { name: "Guardar en Próximos" }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({
    status: "upcoming",
    release: "2199-02-03",
    year: 2199,
  });
});

test("the full form keeps what was typed in the quick form", async ({
  page,
}) => {
  const saves = await pickGame(page, { release: "2199-01-01", year: 2199 });
  await destination(page, "Lista de deseos").click();
  await page.getByLabel("Prioridad").fill("3");
  await page.getByRole("button", { name: "Abrir formulario completo" }).click();
  await expect(
    page.getByLabel("Nombre del juego", { exact: true }),
  ).toHaveValue("Portal 2");
  await expect(
    page.getByRole("link", { name: "Ver en HowLongToBeat" }),
  ).toBeVisible();
  await expect(page.getByLabel("Estado", { exact: true })).toHaveValue(
    "wishlist",
  );
  await expect(page.getByLabel("Prioridad", { exact: true })).toHaveValue("3");
  await page.getByRole("button", { name: "Guardar entrada" }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({ status: "wishlist", release: "2199-01-01" });
});

test("a duplicate still warns, and going back or closing keeps the quick form", async ({
  page,
}) => {
  const saves = await pickGame(page, { release: "2011-04-18", year: 2011 }, [
    {
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000009",
      gameId: "30000000-0000-4000-8000-000000000009",
      title: "Portal 2",
    },
  ]);
  const priority = page.getByRole("dialog").getByLabel("Prioridad");
  await priority.fill("4");
  await page.getByRole("button", { name: "Guardar en Lista de deseos" }).click();
  await expect(
    page.getByRole("heading", { name: "¿Ya tenés este juego?" }),
  ).toBeVisible();
  expect(saves).toHaveLength(0);
  await page.getByRole("button", { name: "Volver al formulario" }).click();
  await expect(priority).toHaveValue("4");
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByRole("button", { name: "Seguir editando" }).click();
  await expect(priority).toHaveValue("4");
});
