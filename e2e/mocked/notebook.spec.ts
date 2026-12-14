import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JournalEntry } from "../../src/lib/journal/journal-types";
import { emptyRecord } from "../../src/lib/types";
import { openFullGame } from "./open-full-game";

// A side panel on desktop, a dialog on smaller screens.
const notebook = (page: Page) =>
  page
    .getByRole("complementary", { name: "Cuaderno" })
    .or(page.getByRole("dialog", { name: "Cuaderno" }));

async function mockApp(page: Page, initialContent = "Previous notebook note") {
  const state = {
    content: initialContent,
    getFailures: 0,
    putFailures: 0,
    writes: [] as unknown[],
    records: [] as JournalEntry[],
    recordWrites: [] as JournalEntry[],
    recordFailures: 0,
  };

  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/notebook") {
      if (request.method() === "GET" && state.getFailures > 0) {
        state.getFailures -= 1;
        return route.fulfill({
          status: 503,
          json: {
            error: "Notebook unavailable",
            code: "TEMPORARY",
          },
        });
      }
      if (request.method() === "GET")
        return route.fulfill({ json: { content: state.content } });

      const body = request.postDataJSON() as { content?: unknown };
      state.writes.push(body);
      if (state.putFailures > 0) {
        state.putFailures -= 1;
        return route.fulfill({
          status: 503,
          json: { error: "Notebook unavailable", code: "TEMPORARY" },
        });
      }
      if (typeof body.content === "string") state.content = body.content;
      return route.fulfill({ json: { content: state.content } });
    }
    if (path === "/api/records") {
      if (request.method() === "POST") {
        const input = request.postDataJSON() as JournalEntry;
        state.recordWrites.push(input);
        if (state.recordFailures > 0) {
          state.recordFailures -= 1;
          return route.fulfill({
            status: 503,
            json: { error: "No se pudo guardar el juego.", code: "TEMPORARY" },
          });
        }
        const index = state.records.findIndex(
          (record) => record.id === input.id,
        );
        if (state.records[index]?.updated_at !== input.updated_at)
          return route.fulfill({
            status: 409,
            json: { error: "CONFLICT: stale game", code: "CONFLICT" },
          });
        const record = { ...input, updated_at: "2026-11-11T10:02:00Z" };
        state.records[index] = record;
        return route.fulfill({
          json: { id: record.id, gameId: record.gameId, record },
        });
      }
      return route.fulfill({
        json: {
          records: state.records,
          member: { display_name: "Fixture", role: "member" },
        },
      });
    }
    if (path === "/api/notifications")
      return route.fulfill({
        json: {
          items: [],
          unreadCount: 0,
          nextCursor: null,
          checkedAt: new Date().toISOString(),
        },
      });
    if (path === "/api/sharing")
      return route.fulfill({ json: { shared: [], members: [], grants: [] } });
    if (path === "/api/backups/drive")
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
    if (path === "/api/backups")
      return route.fulfill({
        json: {
          checkedAt: new Date().toISOString(),
          latest: null,
          lastSuccess: null,
        },
      });
    return route.fulfill({ json: [] });
  });

  return state;
}

test("the header stays visible while scrolling and dialogs open above it", async ({
  page,
}) => {
  await mockApp(page);
  for (const width of [1280, 390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=settings");
    await expect(
      page.getByRole("heading", {
        name: "Apariencia y preferencias",
        exact: true,
      }),
    ).toBeAttached();
    await page.evaluate(() =>
      window.scrollTo({ top: 600, behavior: "instant" }),
    );
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(300);
    const header = await page.locator(".topbar").boundingBox();
    expect(Math.abs(header!.y)).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: join(tmpdir(), `notebook-sticky-header-${width}.png`),
    });
    await page
      .getByRole("button", { name: "Abrir cuaderno", exact: true })
      .click();
    const dialog = notebook(page);
    await expect(
      dialog.getByRole("textbox", { name: "Notas", exact: true }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
});

test("the notebook opens beside notifications and persists exact plain text", async ({
  page,
}) => {
  const state = await mockApp(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library");

  const topbarButtons = page.locator(".topbar-right > button");
  await expect(topbarButtons.nth(0)).toHaveAttribute(
    "aria-label",
    "Abrir cuaderno",
  );
  await expect(topbarButtons.nth(1)).toHaveAttribute(
    "aria-label",
    "Ver notificaciones",
  );
  await topbarButtons.nth(0).click();
  const dialog = notebook(page);
  const notes = dialog.getByRole("textbox", { name: "Notas" });
  await expect(notes).toHaveValue("Previous notebook note");
  await page.screenshot({
    path: join(tmpdir(), "notebook-modal-desktop.png"),
    fullPage: true,
    animations: "disabled",
  });

  const exactText = "  First line\n\n<script>plain text</script> 世界\n ";
  await notes.fill(exactText);
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Guardado");
  expect(state.writes).toEqual([{ content: exactText }]);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  await topbarButtons.nth(0).click();
  await expect(dialog.getByRole("textbox", { name: "Notas" })).toHaveValue(
    exactText,
  );
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await page.reload();
  await topbarButtons.nth(0).click();
  await expect(dialog.getByRole("textbox", { name: "Notas" })).toHaveValue(
    exactText,
  );

  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator(".topbar-right")
    .getByRole("button", { name: "Abrir cuaderno" })
    .click();
  await expect(page.getByRole("textbox", { name: "Notas" })).toHaveValue(
    exactText,
  );
  await page.screenshot({
    path: join(tmpdir(), "notebook-modal-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
});

test("save failures keep the draft available for retry", async ({ page }) => {
  const state = await mockApp(page, "");
  state.putFailures = 1;
  await page.goto("./?tab=journal");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  const dialog = notebook(page);
  const notes = dialog.getByRole("textbox", { name: "Notas" });
  await expect(notes).toHaveValue("");
  await notes.fill("keep this unsaved draft");
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(notes).toHaveValue("keep this unsaved draft");
  await expect(
    dialog.getByRole("button", { name: "Guardar", exact: true }),
  ).toBeEnabled();
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Guardado");
  expect(state.content).toBe("keep this unsaved draft");
});

test("failed initial loading blocks blank saves and can be retried", async ({
  page,
}) => {
  const state = await mockApp(page, "Existing server notes");
  state.getFailures = 1;
  await page.goto("./?tab=statistics");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  const dialog = notebook(page);
  const notes = dialog.getByRole("textbox", { name: "Notas" });
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(notes).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "Guardar", exact: true }),
  ).toBeDisabled();
  expect(state.writes).toHaveLength(0);
  await dialog.getByRole("button", { name: "Reintentar carga" }).click();
  await expect(notes).toHaveValue("Existing server notes");
  await expect(
    dialog.getByRole("button", { name: "Guardar", exact: true }),
  ).toBeEnabled();
  expect(state.writes).toHaveLength(0);
});

test("shows how to add a game note when no games are in progress", async ({
  page,
}) => {
  const state = await mockApp(page, "");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?tab=library");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();

  const dialog = notebook(page);
  await expect(
    dialog.getByText("Acá aparecen los juegos marcados como Jugando."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("combobox", { name: "Juego en curso" }),
  ).toBeDisabled();
  const notes = dialog.getByRole("textbox", { name: "Notas" });
  await notes.fill("General notebook note");
  await expect(
    dialog.getByRole("button", { name: "Agregar al recordatorio" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Guardado");
  expect(state.content).toBe("General notebook note");
  expect(state.recordWrites).toHaveLength(0);
});

for (const width of [1280, 390]) {
  test(`adds a notebook note to a game in progress at ${width}px`, async ({
    page,
  }) => {
    const conflict = width === 1280;
    const state = await mockApp(page);
    const currentGame: JournalEntry = {
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000001",
      gameId: "30000000-0000-4000-8000-000000000001",
      title: "Current game",
      status: "playing",
      review_details: "Previous game comment",
      reminder: "Previous game reminder",
      updated_at: "2026-11-11T10:00:00Z",
    };
    state.records = [
      currentGame,
      {
        ...currentGame,
        id: "20000000-0000-4000-8000-000000000002",
        gameId: "30000000-0000-4000-8000-000000000002",
        title: "Finished game",
        status: "completed",
      },
    ];
    if (!conflict) state.recordFailures = 1;
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library&year=all");
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();

    const dialog = notebook(page);
    const notes = dialog.getByRole("textbox", { name: "Notas" });
    const games = dialog.getByRole("combobox", { name: "Juego en curso" });
    const add = dialog.getByRole("button", { name: "Agregar al recordatorio" });
    const text = "New note\nSecond line";

    await expect(notes).toHaveValue("Previous notebook note");
    await notes.fill(text);
    await expect(games.getByRole("option")).toHaveText([
      "Elegí un juego",
      "Current game",
    ]);
    await expect(add).toBeDisabled();
    await games.selectOption({ label: "Current game" });

    if (conflict) {
      const oversized = "x".repeat(5_000);
      await notes.fill(oversized);
      await add.click();
      await expect(dialog.getByRole("alert")).toHaveText(
        "El recordatorio admite hasta 5.000 caracteres. Acortá el texto.",
      );
      await expect(notes).toHaveValue(oversized);
      expect(state.recordWrites).toHaveLength(0);
      await notes.fill(text);

      state.records[0] = {
        ...currentGame,
        reminder: `${currentGame.reminder}\n\nConcurrently added reminder`,
        updated_at: "2026-11-11T10:01:00Z",
      };
    }
    const current = state.records[0];
    await add.click();

    await expect(dialog.getByRole("alert")).toHaveText(
      conflict
        ? "La partida cambió. Revisá la selección y volvé a intentarlo."
        : "No se pudo guardar el juego.",
    );
    await expect(notes).toHaveValue(text);
    expect(state.recordWrites).toHaveLength(1);
    await add.click();

    await expect(dialog.getByRole("status")).toHaveText(
      "Nota agregada al recordatorio de Current game.",
    );
    await expect(notes).toHaveValue(text);
    await expect(add).toBeDisabled();
    expect(state.records[0].reminder).toBe(`${current.reminder}\n\n${text}`);
    expect(state.records[0].review_details).toBe(currentGame.review_details);
    expect(state.recordWrites).toHaveLength(2);
    expect(state.recordWrites[0]).toMatchObject({
      updated_at: currentGame.updated_at,
    });
    expect(state.recordWrites[1]).toMatchObject({
      id: currentGame.id,
      updated_at: current.updated_at,
    });
    expect(state.writes).toHaveLength(0);

    await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
    await expect(dialog.getByRole("status")).toHaveText("Guardado");
    expect(state.content).toBe(text);
    if (conflict) {
      await dialog.getByRole("button", { name: "Cerrar" }).click();
      await openFullGame(page, currentGame.title);
      await expect(
        page.getByRole("region", { name: "Recordatorio para la próxima partida" }),
      ).toContainText("Concurrently added reminder New note Second line");
    }
  });
}

test("on desktop the notebook sits beside a page that stays usable", async ({ page }) => {
  const state = await mockApp(page);
  state.records = [{
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000001",
    gameId: "30000000-0000-4000-8000-000000000001",
    title: "Current game",
    status: "playing",
    period: "2026",
    updated_at: "2026-11-11T10:00:00Z",
  }];
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library&year=all");
  const trigger = page.getByRole("button", { name: "Abrir cuaderno" });
  await trigger.click();
  const panel = page.getByRole("complementary", { name: "Cuaderno" });
  const notes = panel.getByRole("textbox", { name: "Notas" });
  await expect(notes).toHaveValue("Previous notebook note");
  await expect(page.locator(".modal-overlay")).toHaveCount(0);
  const box = (await panel.boundingBox())!;
  const main = (await page.locator(".main").boundingBox())!;
  expect(box.x + box.width).toBe(1280);
  expect(main.x + main.width).toBeLessThanOrEqual(box.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
  await notes.fill("Written while browsing");
  await page.screenshot({ path: join(tmpdir(), "notebook-panel-list.png"), animations: "disabled" });

  await page.getByRole("button", { name: "Ver detalles de Current game", exact: true }).click();
  await expect(page.locator(".library-notebook-back")).toBeVisible();
  await page.screenshot({ path: join(tmpdir(), "notebook-panel-detail.png"), animations: "disabled" });
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("button", { name: "Próximos" }).click();
  await expect(page).toHaveURL(/tab=upcoming/);
  await page.keyboard.press("Escape");
  await expect(notes).toHaveValue("Written while browsing");

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Buscar en todos mis juegos" });
  await expect(search).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
  await expect(notes).toHaveValue("Written while browsing");

  await notes.focus();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(notes).toHaveValue("Written while browsing");
  await trigger.click();
  await expect(panel).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
});

test("below desktop width the notebook stays a modal and keeps its draft when resized", async ({ page }) => {
  await mockApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?tab=library");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  const dialog = page.getByRole("dialog", { name: "Cuaderno" });
  const notes = dialog.getByRole("textbox", { name: "Notas" });
  await expect(page.locator(".modal-overlay")).toBeVisible();
  await expect(notes).toHaveValue("Previous notebook note");
  await notes.fill("Draft");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Cuaderno" }).getByRole("textbox", { name: "Notas" })).toHaveValue("Draft");
});

test("a game can be searched and added while the notes stay open beside it", async ({ page }) => {
  const long = Array.from({ length: 80 }, (_, line) => `Line ${line}`).join("\n");
  const state = await mockApp(page, long);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library&year=all");
  const panel = page.getByRole("complementary", { name: "Cuaderno" });
  const notes = panel.getByRole("textbox", { name: "Notas" });
  const scrollNotes = async () => {
    const before = await notes.evaluate((node) => node.scrollTop);
    await notes.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => notes.evaluate((node) => node.scrollTop)).toBeGreaterThan(before);
  };
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  await expect(notes).toHaveValue(long);
  const left = (await panel.boundingBox())!.x;

  await page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Buscar en todos mis juegos" });
  const query = search.getByRole("searchbox");
  await expect(query).toBeFocused();
  await query.fill("Missing game");
  await expect(search.getByText("No hay coincidencias.")).toBeVisible();
  await expect(page.locator(".modal-overlay")).toHaveCount(0);
  await scrollNotes();
  await notes.click();
  await expect(query).toHaveValue("Missing game");
  const searchBox = (await search.boundingBox())!;
  expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(left);
  await page.screenshot({ path: join(tmpdir(), "notes-search.png"), animations: "disabled" });

  await search.getByRole("button", { name: "Cerrar" }).click();
  await page.getByRole("button", { name: "Agregar juego", exact: true }).click();
  await expect(search).toHaveCount(0);
  const start = page.getByRole("dialog", { name: "¿Cómo querés cargar el juego?" });
  await expect(start).toBeVisible();
  await start.getByRole("button", { name: /manual/i }).click();
  const editor = page.getByRole("dialog", { name: "Agregar un juego" });
  const title = editor.getByLabel("Nombre del juego", { exact: true });
  await title.fill("Missing game");
  const editorBox = (await editor.boundingBox())!;
  expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(left);
  await scrollNotes();
  await notes.fill("Typed while adding");
  await page.screenshot({ path: join(tmpdir(), "notes-add.png"), animations: "disabled" });
  await expect(page.locator(".notebook-app")).toHaveJSProperty("inert", true);

  // Escape in the notes closes the notes, never the game being added.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(title).toHaveValue("Missing game");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Escape");
  const discard = page.getByRole("dialog", { name: "Descartar cambios" });
  await discard.getByRole("button", { name: "Descartar", exact: false }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notebook-app")).toHaveJSProperty("inert", false);
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  await expect(notes).toHaveValue("Typed while adding");
  expect(state.recordWrites).toHaveLength(0);

  await page.getByRole("button", { name: "Agregar juego", exact: true }).click();
  await start.getByRole("button", { name: "Completar manualmente" }).click();
  await title.fill("Missing game");
  await notes.click();
  await editor.getByRole("button", { name: "Guardar entrada" }).click();
  await expect.poll(() => state.recordWrites.map((record) => record.title)).toEqual(["Missing game"]);
  await expect(notes).toHaveValue("Typed while adding");
});

test("conference games go from the top search to the stores with the notes open", async ({ page }) => {
  const state = await mockApp(page, "Future game\nUnlisted game");
  const url = "https://store.steampowered.com/app/900/";
  const searches: string[] = [];
  await page.route("**/api/store-search?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const term = params.get("q")!;
    searches.push(`${params.get("store")}:${term}`);
    return route.fulfill({
      json: { results: term === "Future game" ? [{ store: "steam", title: term, id: "900", url, platform: "PC" }] : [] },
    });
  });
  await page.route("**/api/store-preview", (route) =>
    route.fulfill({
      json: {
        url,
        store: "steam",
        region: "AR",
        checkedAt: "2026-12-14T12:00:00Z",
        fields: { title: "Future game", platforms: "PC" },
        quote: { name: "Future game", status: "upcoming", price: null, regular: null, currency: null, discount: 0 },
      },
    }),
  );
  await page.route("**/api/records", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const input = route.request().postDataJSON() as JournalEntry;
    state.recordWrites.push(input);
    const suffix = String(state.recordWrites.length).padStart(12, "0");
    const record = {
      ...emptyRecord,
      ...input,
      id: "20000000-0000-4000-8000-" + suffix,
      gameId: "30000000-0000-4000-8000-" + suffix,
      updated_at: "2026-12-14T12:00:00Z",
    };
    state.records.push(record);
    return route.fulfill({ json: { id: record.id, gameId: record.gameId, record } });
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library&year=all");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();
  const notes = notebook(page).getByRole("textbox", { name: "Notas" });
  await expect(notes).toHaveValue("Future game\nUnlisted game");
  const openSearch = page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true });
  const query = page.getByRole("searchbox", { name: "Buscar en todos mis juegos", exact: true });
  const start = page.getByRole("dialog", { name: "¿Cómo querés cargar el juego?" });
  const editor = page.getByRole("dialog", { name: "Agregar un juego" });
  const title = editor.getByLabel("Nombre del juego", { exact: true });

  await openSearch.click();
  await query.fill("Future game");
  await page.screenshot({ path: join(tmpdir(), "notes-stores-link.png"), animations: "disabled" });
  await page.getByRole("button", { name: /Buscar «Future game» en Steam o Nintendo/ }).click();
  await expect(start.getByRole("button", { name: /Future game/ })).toBeVisible();
  await expect(notes).toBeVisible();
  await page.screenshot({ path: join(tmpdir(), "notes-stores.png"), animations: "disabled" });
  await start.getByRole("button", { name: /Future game/ }).click();
  await expect(title).toHaveValue("Future game");
  await editor.getByRole("button", { name: "Guardar entrada" }).click();
  await expect(editor).toHaveCount(0);

  // Enter goes straight to the stores when the journal has no match.
  await openSearch.click();
  await query.fill("Unlisted game");
  await query.press("Enter");
  await expect(start.getByText("No encontramos juegos con ese título.")).toBeVisible();
  await start.getByRole("button", { name: "Completar manualmente" }).click();
  await expect(title).toHaveValue("Unlisted game");
  await editor.getByRole("button", { name: "Guardar entrada" }).click();
  await expect(editor).toHaveCount(0);

  expect(searches).toEqual(["steam:Future game", "steam:Unlisted game"]);
  expect(state.recordWrites.map(({ title, status }) => [title, status])).toEqual([
    ["Future game", "upcoming"],
    ["Unlisted game", "wishlist"],
  ]);
  await expect(notes).toHaveValue("Future game\nUnlisted game");
});
