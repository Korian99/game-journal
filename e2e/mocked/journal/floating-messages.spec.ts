import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openFullGame } from "../support/open-full-game";

async function openWishlist(page: Page) {
  let records = Array.from({ length: 30 }, (_, index) => ({
    ...emptyRecord,
    id: `20000000-0000-4000-8000-0000000003${String(index).padStart(2, "0")}`,
    gameId: `30000000-0000-4000-8000-0000000003${String(index).padStart(2, "0")}`,
    title: `Deseo ${String(index).padStart(2, "0")}`,
    status: "wishlist",
    updated_at: "2026-10-21T10:00:00Z",
  }));
  const removed: typeof records = [];
  let failRestore = false;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === "/api/records" && method === "DELETE") {
      const { id } = route.request().postDataJSON() as { id: string };
      removed.push(...records.filter((record) => record.id === id));
      records = records.filter((record) => record.id !== id);
      return route.fulfill({ json: { ok: true } });
    }
    if (path === "/api/trash" && method === "PATCH") {
      if (failRestore)
        return route.fulfill({ status: 503, json: { error: "No se pudo restaurar.", code: "TEMPORARY" } });
      records = [...records, ...removed.splice(0)];
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json:
        path === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : path === "/api/sharing"
            ? { shared: [], members: [], grants: [] }
            : [],
    });
  });
  await page.goto("./?tab=wishlist");
  return { failRestores: () => { failRestore = true; } };
}

async function deleteLastGame(page: Page) {
  const open = page
    .getByRole("button", { name: /^(Ver detalles de|Editar rápidamente) Deseo/ })
    .filter({ visible: true })
    .last();
  await open.scrollIntoViewIfNeeded();
  const title = (await open.getAttribute("aria-label"))!.replace(
    /^(Ver detalles de|Editar rápidamente) /,
    "",
  );
  await openFullGame(page, title);
  await page.getByRole("button", { name: "Opciones del juego" }).click();
  await page.getByRole("button", { name: "Eliminar entrada", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar eliminación", exact: true }).click();
  return title;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 700 },
]) {
  test(`undo stays on screen after deleting far down the list at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openWishlist(page);
    const title = await deleteLastGame(page);
    const undo = page.getByRole("button", { name: "Deshacer", exact: true });
    await expect(undo).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    // One message for one deletion.
    await expect(page.locator(".floating-messages .banner")).toHaveCount(1);
    await undo.click();
    await expect(page.getByText("Entrada restaurada.")).toBeInViewport({ ratio: 1 });
    await expect(page.getByText(title, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  });
}

test("a failed undo shows its error on screen and can be tried again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { failRestores } = await openWishlist(page);
  failRestores();
  await deleteLastGame(page);
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("No se pudo restaurar.")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Deshacer", exact: true })).toBeInViewport({ ratio: 1 });
});

test("the undo message does not cover the save bar of a new edit", async ({ page }) => {
  await openWishlist(page);
  await deleteLastGame(page);
  await page.getByRole("button", { name: "Editar Hs. estimadas de Deseo 20", exact: true }).click();
  const message = page.locator(".floating-messages .banner");
  const bar = page.locator(".inline-edit-bar");
  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(message).toBeInViewport({ ratio: 1 });
  const messageBox = (await message.boundingBox())!;
  expect(messageBox.y + messageBox.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
});

test("deleting from an open game in the library shows only the undo message", async ({ page }) => {
  const entry = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000399",
    title: "Juego terminado",
    status: "completed",
    updated_at: "2026-10-21T10:00:00Z",
  };
  let records = [entry];
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records" && route.request().method() === "DELETE") {
      records = [];
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json:
        path === "/api/records"
          ? { records, member: { role: "member", display_name: "Fixture" } }
          : [],
    });
  });
  await page.goto("./?tab=library&year=all");
  await openFullGame(page, entry.title);
  await page.getByRole("button", { name: "Opciones del juego" }).click();
  await page.getByRole("button", { name: "Eliminar entrada", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar eliminación", exact: true }).click();
  await expect(page.getByRole("button", { name: "Deshacer", exact: true })).toBeVisible();
  expect(await page.locator(".floating-messages .banner").allTextContents()).toEqual([
    "Entrada en Papelera.Deshacer",
  ]);
});
