import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openSettingsModule } from "../support/open-settings-module";

const batchId = "40000000-0000-4000-8000-000000000001";
const incoming = (title: string) => ({ ...emptyRecord, title, sourceKey: title, status: "completed" });
const plan = [
  { incoming: incoming("New game"), kind: "add", changes: { title: "New game" }, conflicts: [] },
  {
    incoming: { ...incoming("Changed twice"), rating: 80 },
    id: "20000000-0000-4000-8000-000000000001",
    kind: "conflict",
    changes: {},
    conflicts: ["rating"],
  },
];

/** Stands in for Google's sign-in and file picker, which choose one spreadsheet. */
async function mockGoogle(page: Page) {
  await page.route("https://apis.google.com/js/api.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.gapi = { load: (name, ready) => ready() };",
    }),
  );
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
        class PickerBuilder {
          constructor() {
            return new Proxy(this, { get: (target, name, builder) => {
              if (name === "setCallback") return (callback) => { target.callback = callback; return builder; };
              if (name === "build") return () => ({ setVisible: () => target.callback({ action: "picked", docs: [{ id: "sheet-id" }] }) });
              return () => builder;
            } });
          }
        }
        window.google = {
          accounts: { oauth2: { initTokenClient: ({ callback }) => ({
            requestAccessToken: () => callback({ access_token: "token" }),
          }) } },
          picker: { PickerBuilder, DocsView: class {}, ViewId: { SPREADSHEETS: "" } },
        };`,
    }),
  );
}

async function mockApp(page: Page) {
  const sent: Record<string, unknown>[] = [];
  await mockGoogle(page);
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/import") {
      const body = route.request().postDataJSON();
      sent.push(body);
      return route.fulfill({
        json: body.action === "apply" ? { ok: true } : { batchId, plan },
      });
    }
    const answers: Record<string, unknown> = {
      "/api/records": {
        records: [],
        member: { display_name: "Fixture", role: "admin" },
      },
      "/api/notifications": {
        items: [],
        unreadCount: 0,
        nextCursor: null,
        checkedAt: "2026-12-20T11:00:00Z",
      },
      "/api/backups": { checkedAt: null, latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: answers[path] ?? [] });
  });
  return sent;
}

test("a sheet import waits for every conflict, and forgets the answers of a cancelled review", async ({ page }) => {
  const sent = await mockApp(page);
  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Datos");
  const start = page.getByRole("button", { name: "Importar desde Google Sheets" });
  const review = page.getByRole("dialog", { name: "Revisar importación" });
  const choice = review.getByRole("combobox", { name: "rating" });
  const confirm = review.getByRole("button", { name: "Confirmar importación" });

  await start.click();
  await expect(review).toContainText("1 nuevas · 0 cambios · 1 con conflictos");
  await expect(confirm).toBeDisabled();
  await choice.selectOption("sheet");
  await expect(confirm).toBeEnabled();
  await review.getByRole("button", { name: "Cerrar" }).click();
  await expect(review).toHaveCount(0);

  await start.click();
  await expect(choice).toHaveValue("");
  await expect(confirm).toBeDisabled();
  await choice.selectOption("app");
  await confirm.click();
  await expect(review).toHaveCount(0);
  await expect(page.getByText("Importación aplicada.")).toBeVisible();
  expect(sent).toEqual([
    { token: "token", spreadsheetId: "sheet-id" },
    { token: "token", spreadsheetId: "sheet-id" },
    { action: "apply", batchId, resolutions: { "Changed twice": { rating: "app" } } },
  ]);
});
