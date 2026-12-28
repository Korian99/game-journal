import { expect, test, type Page } from "@playwright/test";
import { emptyRecord, type JournalRecord } from "@/lib/types";
import { openSettingsModule } from "../support/open-settings-module";

const uuid = (prefix: string, index: number) =>
  `${prefix}0000000-0000-4000-8000-00000000000${index}`;
const game = (index: number, title: string, hours: number | null) => ({
  ...emptyRecord,
  id: uuid("2", index),
  gameId: uuid("3", index),
  title,
  hours,
  status: "completed" as const,
  device: "PC",
  updated_at: "2026-12-01T10:00:00Z",
});

async function setup(page: Page, options: { role?: string; failTitle?: string } = {}) {
  let records = [
    game(1, "Hollow Knight", null),
    game(2, "Outer Wilds", null),
    game(3, "Hades", 40),
  ];
  const saves: { title: string; hours: number }[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records" && route.request().method() === "POST") {
      const input = route.request().postDataJSON() as JournalRecord & { gameId: string };
      if (input.title === options.failTitle)
        return route.fulfill({
          status: 503,
          json: { error: "Servicio no disponible", code: "TEMPORARY" },
        });
      saves.push({ title: input.title, hours: input.hours! });
      const record = { ...input, updated_at: "2026-12-02T10:00:00Z" };
      records = records.map((item) =>
        item.id === record.id ? { ...item, ...record } as typeof item : item,
      );
      return route.fulfill({ json: { id: record.id, gameId: record.gameId, record } });
    }
    const json: Record<string, unknown> = {
      "/api/records": {
        records,
        member: { id: uuid("1", 1), display_name: "Fixture", role: options.role ?? "admin" },
      },
      "/api/offers": records.map((record, index) => ({
        id: uuid("4", index + 1),
        game_id: record.gameId,
        url: `https://store.steampowered.com/app/${index + 1}/`,
        store: "steam",
        region: "AR",
        currency: null,
        price: null,
        regular_price: null,
        discount: 0,
        status: "available",
        checked_at: null,
        error: null,
        watched: false,
        target_price: null,
      })),
      "/api/steam-hours": {
        games: [
          { appId: "1", hours: 48.2 },
          { appId: "2", hours: 23.7 },
          { appId: "3", hours: 57.3 },
        ],
      },
      "/api/notifications": {
        items: [],
        unreadCount: 0,
        nextCursor: null,
        checkedAt: new Date().toISOString(),
      },
      "/api/sharing": { shared: [], members: [], grants: [] },
    };
    return route.fulfill({ json: json[path] ?? [] });
  });
  await page.goto("./?tab=settings");
  return saves;
}

for (const width of [1280, 390])
  test(`reviews Steam hours and saves only the ticked games at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const saves = await setup(page);
    await openSettingsModule(page, "Horas de Steam");
    await page.getByRole("button", { name: "Traer horas de Steam" }).click();
    const dialog = page.getByRole("dialog", { name: "Horas de Steam" });
    await expect(dialog.getByRole("checkbox", { name: /Hollow Knight/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: /Outer Wilds/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: /Hades: 40 h/ })).not.toBeChecked();
    expect(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true);
    await dialog.getByRole("checkbox", { name: /Outer Wilds/ }).uncheck();
    expect(saves).toEqual([]);
    await dialog.getByRole("button", { name: "Guardar 1 juego", exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Horas guardadas en 1 juego.")).toBeVisible();
    expect(saves).toEqual([{ title: "Hollow Knight", hours: 48.2 }]);
  });

test("keeps only the failed games after a partial save", async ({ page }) => {
  const saves = await setup(page, { failTitle: "Outer Wilds" });
  await openSettingsModule(page, "Horas de Steam");
  await page.getByRole("button", { name: "Traer horas de Steam" }).click();
  const dialog = page.getByRole("dialog", { name: "Horas de Steam" });
  await dialog.getByRole("button", { name: "Guardar 2 juegos" }).click();
  await expect(dialog.getByRole("alert")).toContainText("No se guardó: Outer Wilds.");
  await expect(dialog.getByRole("checkbox", { name: /Hollow Knight/ })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Guardar 1 juego", exact: true })).toBeEnabled();
  expect(saves).toEqual([{ title: "Hollow Knight", hours: 48.2 }]);
});

test("hides the administrator's panels from other members", async ({ page }) => {
  await setup(page, { role: "member" });
  await expect(page.getByRole("heading", { name: "Datos", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Horas de Steam" })).toHaveCount(0);
  await openSettingsModule(page, "Datos");
  // The Drive copy and the Sheets import run on the administrator's Google app.
  await expect(page.getByRole("button", { name: "Importar desde Google Sheets" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Exportar Excel" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Copia en Google Drive" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Respaldos automáticos" })).toBeVisible();
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("#settings-backup-title")).toHaveCount(0);
  await expect(page.getByText("copia externa")).toHaveCount(0);
});

test("shows the Drive copy and the Sheets import to the administrator", async ({ page }) => {
  await setup(page);
  await openSettingsModule(page, "Datos");
  await expect(page.getByRole("button", { name: "Importar desde Google Sheets" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Copia en Google Drive" })).toBeVisible();
});
