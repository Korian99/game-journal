import { test, expect } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openSettingsModule } from "../support/open-settings-module";
for (const failRefresh of [false, true]) {
  test(
    "confirmed deletion supports undo and restore" +
      (failRefresh ? " after a failed refresh" : ""),
    async ({ page }) => {
      const entry = {
        ...emptyRecord,
        id: "20000000-0000-4000-8000-000000000001",
        gameId: "30000000-0000-4000-8000-000000000001",
        title: "Recovery UI fixture",
        status: "playing",
        started: "2026-10-01",
        review_details: "Review to preserve",
        updated_at: "2026-10-21T10:00:00Z",
      };
      let records = [entry],
        trash: (typeof entry & { deleted_at: string })[] = [];
      await page.route("**/api/**", async (route) => {
        const url = new URL(route.request().url()),
          method = route.request().method();
        if (url.pathname === "/api/records") {
          if (method === "DELETE") {
            trash = [{ ...entry, deleted_at: "2026-10-21T11:00:00Z" }];
            records = [];
            return route.fulfill({ json: { ok: true } });
          }
          if (failRefresh && trash.length)
            return route.fulfill({
              status: 503,
              json: { error: "Record refresh unavailable", code: "TEMPORARY" },
            });
          return route.fulfill({
            json: {
              records,
              member: { display_name: "Fixture", role: "member" },
            },
          });
        }
        if (url.pathname === "/api/trash") {
          if (method === "PATCH") {
            records = [entry];
            trash = [];
            return route.fulfill({ json: { ok: true } });
          }
          return route.fulfill({ json: trash });
        }
        if (url.pathname === "/api/backups/drive")
          return route.fulfill({
            json: {
              configured: false,
              connected: false,
              state: "disconnected",
              folderId: null,
              errorCode: null,
              recoveryVerifiedAt: null,
              latest: null,
              lastSuccess: null,
              checkedAt: new Date().toISOString(),
            },
          });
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
      await page.goto("./?year=2026");
      async function remove() {
        await page
          .getByRole("button", {
            name: "Ver detalles de " + entry.title,
            exact: true,
          })
          .click();
        await page.getByRole("button", { name: "Opciones del juego" }).click();
        await page
          .getByRole("button", { name: "Eliminar entrada", exact: true })
          .click();
        await page
          .getByRole("button", { name: "Confirmar eliminación", exact: true })
          .click();
      }
      await remove();
      await expect(page.locator("table")).toHaveCount(0);
      await page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await expect(
        page.locator("table").getByText(entry.title, { exact: true }),
      ).toBeVisible();
      await remove();
      await page
        .getByRole("button", { name: "Configuración", exact: true })
        .click();
  await openSettingsModule(page, "Papelera");
      await expect(
        page.getByRole("heading", { name: "Papelera", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Restaurar", exact: true })
        .click();
      await expect(
        page.getByText("La papelera está vacía.", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Biblioteca", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: "Ver detalles de " + entry.title,
          exact: true,
        })
        .click();
      // Biblioteca shows the restored review in the notebook detail summary.
      await expect(
        page.getByRole("button", {
          name: "Editar Comentarios adicionales de " + entry.title,
          exact: true,
        }),
      ).toHaveText(entry.review_details);
    },
  );
}
test("undo brings the game back while an older refresh is still running", async ({
  page,
}) => {
  const entry = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000001",
    gameId: "30000000-0000-4000-8000-000000000001",
    title: "Slow refresh fixture",
    status: "playing",
    started: "2026-10-01",
    updated_at: "2026-10-21T10:00:00Z",
  };
  let records = [entry];
  let hold = false;
  const held: (() => Promise<void>)[] = [];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (pathname === "/api/records" && method === "DELETE") {
      records = [];
      return route.fulfill({ json: { ok: true } });
    }
    if (pathname === "/api/trash" && method === "PATCH") {
      records = [entry];
      return route.fulfill({ json: { ok: true } });
    }
    if (pathname === "/api/records") {
      // The answer is what the server had when the request arrived.
      const json = {
        records,
        member: { display_name: "Fixture", role: "member" },
      };
      if (hold) {
        hold = false;
        held.push(() => route.fulfill({ json }));
        return;
      }
      return route.fulfill({ json });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("./?year=2026");
  await page
    .getByRole("button", { name: "Ver detalles de " + entry.title, exact: true })
    .click();
  await page.getByRole("button", { name: "Opciones del juego" }).click();
  await page
    .getByRole("button", { name: "Eliminar entrada", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar eliminación", exact: true })
    .click();
  const undo = page.getByRole("button", { name: "Deshacer", exact: true });
  await expect(undo).toBeEnabled();
  // Coming back to the tab refreshes the list, which still lacks the game.
  hold = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => held.length).toBe(1);
  const restored = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/trash",
  );
  await undo.click();
  await restored;
  await held[0]();
  await expect(page.getByText("Entrada restaurada.")).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Ver detalles de " + entry.title,
      exact: true,
    }),
  ).toBeVisible();
});
