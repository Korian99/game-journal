import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openSettingsModule } from "../support/open-settings-module";

const played = {
  ...emptyRecord,
  id: "20000000-0000-4000-8000-000000000001",
  gameId: "30000000-0000-4000-8000-000000000001",
  title: "Open game",
  status: "playing",
  period: "2026",
  reminder: "Buscar la llave",
  updated_at: "2026-12-20T10:00:00Z",
};
const wished = {
  ...emptyRecord,
  id: "20000000-0000-4000-8000-000000000002",
  gameId: "30000000-0000-4000-8000-000000000002",
  title: "Discounted game",
  status: "wishlist",
};

async function mockApp(page: Page) {
  const state = { reads: 0 };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/notifications") {
      if (route.request().method() === "PATCH") state.reads += 1;
      return route.fulfill({
        json: {
          items: [
            {
              id: "10000000-0000-4000-8000-000000000001",
              title: "New discount",
              body: "USD 8 · 50% OFF",
              kind: "discount",
              game_id: wished.gameId,
              created_at: "2026-12-20T10:00:00Z",
              read_at: null,
              url: "/?tab=wishlist",
            },
          ],
          unreadCount: 1,
          nextCursor: null,
          checkedAt: "2026-12-20T11:00:00Z",
        },
      });
    }
    const answers: Record<string, unknown> = {
      "/api/records": {
        records: [played, wished],
        member: { display_name: "Fixture", role: "member" },
      },
      "/api/notebook": { content: "Nota guardada" },
      "/api/scoring": {
        entries: [{ score_threshold: 100, meaning: "Un juego perfecto" }],
      },
      "/api/series": { series: [] },
      "/api/backups": { checkedAt: null, latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: answers[path] ?? [] });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  return state;
}

const menu = (page: Page) =>
  page.getByRole("navigation", { name: "Navegación principal" });

/** Tries to close the page, and says whether the browser asked first. */
async function asksBeforeClosing(page: Page) {
  const asked = page
    .waitForEvent("dialog", { timeout: 3000 })
    .then(async (dialog) => {
      await dialog.dismiss();
      return dialog.type() === "beforeunload";
    })
    .catch(() => false);
  await page.close({ runBeforeUnload: true });
  return asked;
}

test("a notification does not drop the edit of the open game", async ({ page }) => {
  const state = await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + played.id);
  await page.getByRole("tab", { name: "Más", exact: true }).click();
  const scale = page.getByRole("combobox", { name: "Escala de producción", exact: true });
  await scale.selectOption("indie");
  const drawer = page.getByRole("dialog", { name: "Notificaciones" });
  const notification = drawer.getByRole("link", { name: /New discount/ });
  await page.getByRole("button", { name: "Ver notificaciones" }).click();
  await notification.click();
  await expect(drawer).toHaveCount(0);
  await expect(
    page.getByText("Guardá o cancelá la edición antes de salir de la ficha."),
  ).toBeVisible();
  await expect(scale).toHaveValue("indie");
  expect(new URL(page.url()).searchParams.get("detail")).toBe(played.id);
  // It was not opened, so it still counts as unread.
  expect(state.reads).toBe(0);

  await page.getByRole("button", { name: "← Biblioteca" }).click();
  await page.getByRole("button", { name: "Descartar cambios", exact: true }).click();
  await expect(page.locator(".game-page")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver notificaciones" }).click();
  await notification.click();
  await expect(page).toHaveURL(new RegExp("tab=wishlist.*entry=" + wished.id));
  await expect.poll(() => state.reads).toBe(1);
});

test("leaving Configuración does not drop the scoring guide's changes", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library");
  await menu(page).getByRole("button", { name: "Configuración" }).click();
  await openSettingsModule(page, "Guía de reseñas");
  const guide = page.getByRole("region", { name: "Guía de reseñas", exact: true });
  await guide.getByRole("button", { name: "Editar guía" }).click();
  const meaning = guide.getByLabel("Significado 1", { exact: true });
  await meaning.fill("Mi máximo puntaje");
  const refused = page.getByText(
    "Guardá o cancelá los cambios de la guía antes de salir de esta pantalla.",
  );
  await menu(page).getByRole("button", { name: "Estadísticas" }).click();
  await expect(refused).toBeVisible();
  await expect(meaning).toHaveValue("Mi máximo puntaje");
  await expect(refused).toHaveCount(0);
  await page.goBack();
  await expect(refused).toBeVisible();
  await expect(meaning).toHaveValue("Mi máximo puntaje");

  page.once("dialog", (dialog) => dialog.accept());
  await guide.getByRole("button", { name: "Cancelar", exact: true }).click();
  await menu(page).getByRole("button", { name: "Estadísticas" }).click();
  await expect(page).toHaveURL(/tab=statistics/);
});

test("Cuaderno's unsaved text asks before the page closes or the session ends", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library");
  await menu(page).getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  const notes = page.getByRole("complementary", { name: "Cuaderno" });
  const text = notes.getByRole("textbox", { name: "Notas", exact: true });
  await expect(text).toHaveValue("Nota guardada");
  await text.fill("Nota guardada\nHollow Knight");
  // Another screen keeps the text, so nothing has to be asked there.
  await menu(page).getByRole("button", { name: "Estadísticas" }).click();
  await expect(page).toHaveURL(/tab=statistics/);
  await expect(text).toHaveValue("Nota guardada\nHollow Knight");

  await page.getByRole("button", { name: "Cerrar sesión", exact: true }).click();
  await expect(
    page.getByText(
      "Guardá o borrá lo que escribiste en Cuaderno antes de salir de tu cuenta.",
    ),
  ).toBeVisible();
  expect(await asksBeforeClosing(page)).toBe(true);
  await expect(text).toHaveValue("Nota guardada\nHollow Knight");

  await text.fill("Nota guardada");
  expect(await asksBeforeClosing(page)).toBe(false);
});

test("Volver a la celda returns to the open game's own cell", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + played.id);
  const summary = page.locator(".game-page");
  await summary.getByRole("button", { name: "Editar Notas de " + played.title }).click();
  const input = summary.locator("[data-inline-input]");
  await input.fill("Buscar la otra llave");
  await input.blur();
  await page.getByRole("button", { name: "Volver a la celda" }).click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Buscar la otra llave");
});
