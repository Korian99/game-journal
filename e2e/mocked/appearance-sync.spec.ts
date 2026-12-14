import { expect, test, type Page } from "@playwright/test";
import { palettePresets } from "../../src/features/settings/journal-palette";
import { mockMemberAppearance } from "./mock-member-appearance";

const memberId = "10000000-0000-4000-8000-000000000001";
const entryId = "20000000-0000-4000-8000-000000000001";
const plum = palettePresets.find(({ label }) => label === "Ciruela")!.palette;

async function mockJournal(page: Page) {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records") {
      return route.fulfill({ json: { records: [], member: { id: memberId, role: "member", display_name: "Fixture" } } });
    }
    if (path === "/api/sharing") return route.fulfill({ json: { shared: [], members: [], grants: [] } });
    return route.fulfill({ json: [] });
  });
}

test("appearance saved on this device moves to the account once and is then cleared locally", async ({ page }) => {
  await mockJournal(page);
  const stored = await mockMemberAppearance(page, () => memberId);
  const writes: { method: string; body: unknown }[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/appearance") && request.method() !== "GET") {
      writes.push({ method: request.method(), body: request.postDataJSON() });
    }
  });
  await page.addInitScript(({ memberId, entryId, plum }) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("journal-theme", "light");
    localStorage.setItem(`journal-custom-palette:${memberId}`, JSON.stringify(plum));
    localStorage.setItem(`journal-library-cover:${memberId}`, entryId);
  }, { memberId, entryId, plum });

  const pageBackground = page.locator(".main");
  await page.goto("./?tab=settings");
  await expect(pageBackground).toHaveCSS("background-color", "rgb(245, 234, 242)");
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  expect(writes).toEqual([{
    method: "PUT",
    body: { memberId, patch: { mode: "light", palette: plum, game: { entryId, color: "#a46b32" } } },
  }]);
  const legacyKeys = ["journal-theme", `journal-custom-palette:${memberId}`, `journal-library-cover:${memberId}`];
  await expect.poll(() => page.evaluate((keys) => keys.filter((key) => localStorage.getItem(key) !== null), legacyKeys))
    .toEqual([]);

  await page.reload();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(245, 234, 242)");
  expect(writes).toHaveLength(1);
  expect(stored.get(memberId)?.palette).toEqual(plum);
});

test("a failed palette save keeps the dialog open and the previous colors until a retry succeeds", async ({ page }) => {
  await mockJournal(page);
  await mockMemberAppearance(page, () => memberId);
  let failNextPatch = true;
  await page.route("**/api/appearance", (route) => {
    if (route.request().method() === "PATCH" && failNextPatch) {
      failNextPatch = false;
      return route.fulfill({ status: 500, json: { error: "Error inesperado", code: "VALIDATION" } });
    }
    return route.fallback();
  });

  const customize = page.getByRole("button", { name: "Personalizar colores", exact: true });
  const dialog = page.getByRole("dialog", { name: "Colores del diario" });
  const pageBackground = page.locator(".main");
  await page.goto("./?tab=settings");
  await expect(customize).toBeVisible({ timeout: 1500 });
  await expect(pageBackground).toHaveCSS("background-color", "rgb(34, 35, 38)");

  await customize.click();
  await dialog.getByRole("button", { name: "Ciruela", exact: true }).click();
  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(page.getByText("No se pudo guardar la apariencia. Volvé a intentarlo.")).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ciruela", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(pageBackground).toHaveCSS("background-color", "rgb(34, 35, 38)");

  await dialog.getByRole("button", { name: "Aplicar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pageBackground).toHaveCSS("background-color", "rgb(35, 26, 41)");
  await page.reload();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(35, 26, 41)");
});

test("a reload shows the saved colors before the journal data arrives", async ({ page }) => {
  // Nothing from the API ever answers, so only the server-provided appearance can color the page.
  await page.route("**/api/**", () => {});
  await page.addInitScript((appearance) => {
    sessionStorage.setItem("fixture-server-appearance", JSON.stringify(appearance));
  }, { memberId, preferences: { mode: "light", palette: plum, game: { entryId, color: "#346ab4" } } });

  await page.goto("./?ssrHydration&tab=settings");
  await expect(page.locator(".main")).toHaveCSS("background-color", "rgb(245, 234, 242)");
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await expect(page.locator(".app-shell")).toHaveClass(/\bhas-game-theme\b/);
  expect(await page.evaluate(() =>
    (window as Window & { __journalHydrationErrors?: string[] }).__journalHydrationErrors,
  )).toEqual([]);
});

test("the account's saved colors replace outdated server-provided ones", async ({ page }) => {
  await mockJournal(page);
  const stored = await mockMemberAppearance(page, () => memberId);
  stored.set(memberId, { mode: "dark", palette: null, game: null });
  await page.addInitScript((appearance) => {
    sessionStorage.setItem("fixture-server-appearance", JSON.stringify(appearance));
  }, { memberId, preferences: { mode: "light", palette: plum, game: null } });

  await page.goto("./?tab=settings");
  await expect(page.locator(".main")).toHaveCSS("background-color", "rgb(34, 35, 38)");
  await expect(page.locator("html")).not.toHaveClass(/\blight\b/);
});
