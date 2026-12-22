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

      const body = request.postDataJSON() as { content?: unknown; previous?: unknown };
      state.writes.push(body);
      if (state.putFailures > 0) {
        state.putFailures -= 1;
        return route.fulfill({
          status: 503,
          json: { error: "Notebook unavailable", code: "TEMPORARY" },
        });
      }
      if (body.previous !== state.content && body.content !== state.content)
        return route.fulfill({
          status: 409,
          json: {
            error: "El cuaderno cambió en otro lugar.",
            code: "CONFLICT",
            details: { content: state.content },
          },
        });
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
  const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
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
  expect(state.writes).toEqual([{ content: exactText, previous: "Previous notebook note" }]);
  await dialog.getByRole("button", { name: "Cerrar" }).click();

  await topbarButtons.nth(0).click();
  await expect(dialog.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue(
    exactText,
  );
  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await page.reload();
  await topbarButtons.nth(0).click();
  await expect(dialog.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue(
    exactText,
  );

  await dialog.getByRole("button", { name: "Cerrar" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator(".topbar-right")
    .getByRole("button", { name: "Abrir cuaderno" })
    .click();
  await expect(page.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue(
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
  const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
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
  const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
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

for (const width of [1280, 390]) {
  test(`notes saved elsewhere are shown before anything is saved at ${width}px`, async ({ page }) => {
    const state = await mockApp(page, "Hades II\nTunic");
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library");
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    const dialog = notebook(page);
    const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
    const save = dialog.getByRole("button", { name: "Guardar", exact: true });
    const changed = dialog.getByRole("alert");
    const joinBoth = changed.getByRole("button", { name: "Juntar los dos" });
    await expect(notes).toHaveValue("Hades II\nTunic");

    // Joining adds only the new lines: Tunic was removed here on purpose.
    await notes.fill("Hades II\nMetroid Prime 4");
    state.content = "Hades II\nTunic\nPokémon Champions";
    await save.click();
    await expect(changed.getByRole("blockquote")).toHaveText(state.content);
    await expect(notes).toHaveValue("Hades II\nMetroid Prime 4");
    await expect(save).toBeDisabled();
    expect(state.content).toBe("Hades II\nTunic\nPokémon Champions");
    await page.screenshot({ path: join(tmpdir(), `notebook-changed-${width}.png`), animations: "disabled" });
    await joinBoth.click();
    await expect(dialog.getByRole("status")).toHaveText("Guardado");
    await expect(changed).toHaveCount(0);
    await expect(notes).toHaveValue("Hades II\nMetroid Prime 4\nPokémon Champions");
    expect(state.content).toBe("Hades II\nMetroid Prime 4\nPokémon Champions");

    // A second change while choosing is shown too.
    await notes.fill("Mine");
    state.content = "First change";
    await save.click();
    await expect(changed.getByText("First change")).toBeVisible();
    state.content = "Second change";
    await changed.getByRole("button", { name: "Seguir con el mío" }).click();
    await expect(changed.getByText("Second change")).toBeVisible();
    expect(state.content).toBe("Second change");
    // Failing to save the chosen text keeps it as an unsaved draft.
    state.putFailures = 1;
    await changed.getByRole("button", { name: "Seguir con el mío" }).click();
    await expect(changed).toHaveText("Notebook unavailable");
    await expect(notes).toHaveValue("Mine");
    await save.click();
    await expect(dialog.getByRole("status")).toHaveText("Guardado");
    expect(state.content).toBe("Mine");

    // Using the saved one writes nothing and leaves no draft behind.
    await notes.fill("Discarded");
    state.content = "";
    await save.click();
    await expect(changed.getByText("(vacío)")).toBeVisible();
    await expect(joinBoth).toHaveCount(0);
    const writes = state.writes.length;
    await changed.getByRole("button", { name: "Usar el guardado" }).click();
    await expect(changed).toHaveCount(0);
    await expect(notes).toHaveValue("");
    expect(state.writes).toHaveLength(writes);
    state.content = "Later note";
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    await expect(notes).toHaveValue("Later note");
  });
}

test("shows how to add a game note when no games are in progress", async ({
  page,
}) => {
  const state = await mockApp(page, "");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?tab=library");
  await page.getByRole("button", { name: "Abrir cuaderno" }).click();

  const dialog = notebook(page);
  await dialog.getByText("Notas de un juego en curso").click();
  await expect(
    dialog.getByText("Acá aparecen los juegos marcados como Jugando."),
  ).toBeVisible();
  await expect(
    dialog.getByRole("combobox", { name: "Juego en curso" }),
  ).toBeDisabled();
  const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
  await notes.fill("General notebook note");
  await expect(
    dialog.getByRole("textbox", { name: "Recordatorio del juego" }),
  ).toHaveCount(0);
  await dialog.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("Guardado");
  expect(state.content).toBe("General notebook note");
  expect(state.recordWrites).toHaveLength(0);
});

for (const width of [1280, 390]) {
  test(`reads and edits the reminder of a game in progress at ${width}px`, async ({
    page,
  }) => {
    const state = await mockApp(page, "New note");
    const currentGame: JournalEntry = {
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000001",
      gameId: "30000000-0000-4000-8000-000000000001",
      title: "Current game",
      status: "playing",
      review_details: "Previous game comment",
      reminder: "Find the key",
      updated_at: "2026-11-11T10:00:00Z",
    };
    state.records = [
      currentGame,
      {
        ...currentGame,
        id: "20000000-0000-4000-8000-000000000002",
        gameId: "30000000-0000-4000-8000-000000000002",
        title: "Other game",
        reminder: "",
      },
      {
        ...currentGame,
        id: "20000000-0000-4000-8000-000000000003",
        gameId: "30000000-0000-4000-8000-000000000003",
        title: "Finished game",
        status: "completed",
      },
    ];
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library&year=all");
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    const dialog = notebook(page);
    const games = dialog.getByRole("combobox", { name: "Juego en curso" });
    const reminder = dialog.getByRole("textbox", { name: "Recordatorio del juego" });
    const save = dialog.getByRole("button", { name: "Guardar recordatorio" });
    await dialog.getByText("Notas de un juego en curso").click();
    await expect(games.getByRole("option")).toHaveText([
      "Elegí un juego",
      "Current game",
      "Other game",
    ]);
    await games.selectOption({ label: "Current game" });
    await expect(reminder).toHaveValue("Find the key");
    await expect(save).toBeDisabled();

    // Each game keeps its own unsaved text, also after closing the notebook.
    await expect(dialog.getByRole("button", { name: "Guardar", exact: true })).toBeVisible();
    await reminder.fill("Key found");
    await expect(dialog.getByRole("button", { name: "Guardar cuaderno" })).toBeVisible();
    await games.selectOption({ label: "Other game" });
    await expect(reminder).toHaveValue("");
    await games.selectOption({ label: "Current game" });
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    await dialog.getByText("Notas de un juego en curso").click();
    await expect(reminder).toHaveValue("Key found");

    await dialog.getByRole("button", { name: "Sumar mis notas" }).click();
    await expect(reminder).toHaveValue("Key found\n\nNew note");
    await page.screenshot({ path: join(tmpdir(), `notebook-reminder-${width}.png`), animations: "disabled" });
    await reminder.fill("x".repeat(5_001));
    await save.click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "El recordatorio admite hasta 5.000 caracteres. Acortá el texto.",
    );
    expect(state.recordWrites).toHaveLength(0);

    await reminder.fill("Key found, go north");
    state.recordFailures = 1;
    await save.click();
    await expect(dialog.getByRole("alert")).toHaveText("No se pudo guardar el juego.");
    await expect(reminder).toHaveValue("Key found, go north");
    await save.click();
    await expect(dialog.getByRole("status")).toHaveText("Recordatorio de Current game guardado.");
    await expect(save).toBeDisabled();
    expect(state.records[0]).toMatchObject({
      reminder: "Key found, go north",
      review_details: "Previous game comment",
    });
    expect(state.writes).toHaveLength(0);
    await expect(dialog.getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("New note");

    if (width < 1100) return;
    await dialog.getByRole("button", { name: "Cerrar" }).click();
    await openFullGame(page, currentGame.title);
    await expect(
      page.getByRole("region", { name: "Recordatorio para la próxima partida" }),
    ).toContainText("Key found, go north");
  });
}

for (const keep of ["mine", "saved"] as const) {
  test(`a reminder changed elsewhere is never overwritten silently (${keep})`, async ({ page }) => {
    const state = await mockApp(page, "");
    const game: JournalEntry = {
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000001",
      gameId: "30000000-0000-4000-8000-000000000001",
      title: "Current game",
      status: "playing",
      reminder: "Old",
      updated_at: "2026-11-11T10:00:00Z",
    };
    state.records = [game];
    await page.goto("./?tab=library&year=all");
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    const dialog = notebook(page);
    const reminder = dialog.getByRole("textbox", { name: "Recordatorio del juego" });
    const save = dialog.getByRole("button", { name: "Guardar recordatorio" });
    await dialog.getByText("Notas de un juego en curso").click();
    await dialog.getByRole("combobox", { name: "Juego en curso" }).selectOption({ label: "Current game" });
    await reminder.fill("Mine");
    state.records[0] = { ...game, reminder: "Written on the phone", updated_at: "2026-11-11T10:01:00Z" };
    await save.click();
    await expect(dialog.getByText("Written on the phone")).toBeVisible();
    await expect(reminder).toHaveValue("Mine");
    await expect(save).toBeDisabled();
    expect(state.records[0].reminder).toBe("Written on the phone");

    if (keep === "saved") {
      await dialog.getByRole("button", { name: "Usar el guardado" }).click();
      await expect(reminder).toHaveValue("Written on the phone");
      await expect(save).toBeDisabled();
      return;
    }
    await dialog.getByRole("button", { name: "Seguir con el mío" }).click();
    await save.click();
    await expect(dialog.getByRole("status")).toHaveText("Recordatorio de Current game guardado.");
    expect(state.records[0].reminder).toBe("Mine");
  });
}

for (const width of [1280, 390]) {
  test(`each line searches its game in the stores at ${width}px`, async ({ page }) => {
    const long = "A very long game name that wraps to a second line in the notebook: Definitive Edition";
    const content = `Known game\n\nFuture game - verano?\n${long}\nLast game (coop)`;
    const state = await mockApp(page, content);
    state.records = [{
      ...emptyRecord,
      id: "20000000-0000-4000-8000-000000000001",
      gameId: "30000000-0000-4000-8000-000000000001",
      title: "Known Game",
      updated_at: "2026-11-11T10:00:00Z",
    }];
    const searches: (string | null)[] = [];
    await page.route("**/api/store-search?**", (route) => {
      searches.push(new URL(route.request().url()).searchParams.get("q"));
      return route.fulfill({ json: { results: [] } });
    });
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library&year=all");
    await page.getByRole("button", { name: "Abrir cuaderno" }).click();
    const dialog = notebook(page);
    const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
    const search = dialog.getByRole("button", { name: /en Steam o Nintendo/ });
    await expect(search).toHaveCount(3);
    await expect(dialog.getByTitle("En tu diario")).toHaveCount(1);
    // Opening checks both stores for the three games not in the journal.
    await expect.poll(() => searches.length).toBe(6);
    searches.length = 0;
    await page.screenshot({ path: join(tmpdir(), `notebook-lines-${width}.png`), animations: "disabled" });

    // The invisible copy of the text wraps exactly like the notes.
    const heights = await notes.evaluate((node: HTMLTextAreaElement) => {
      const lines = document.querySelector<HTMLElement>(".notebook-line-actions")!;
      const copy = lines.lastElementChild!.getBoundingClientRect().bottom - lines.getBoundingClientRect().top;
      node.style.height = "0";
      const written = node.scrollHeight;
      node.style.height = "";
      return { copy, written };
    });
    expect(heights.copy).toBe(heights.written);
    expect(heights.written).toBeGreaterThan(36 * 5);

    // Tab goes from the notes to the button of the current line only.
    await notes.focus();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: /«Last game»/ })).toBeFocused();

    await dialog.getByRole("button", { name: "Buscar «Future game» en Steam o Nintendo" }).click();
    const start = page.getByRole("dialog", { name: "¿Cómo querés cargar el juego?" });
    await expect(start.getByText("No encontramos juegos con ese título.")).toBeVisible();
    expect(searches).toEqual(["Future game"]);
    if (width >= 1100) {
      await expect(search.first()).toBeDisabled();
      await notes.fill(`${content}\nTyped meanwhile`);
    }
    await start.getByRole("button", { name: "Cerrar" }).click();
    await expect(start).toHaveCount(0);
    await expect(search.first()).toBeEnabled();
    await expect(notes).toHaveValue(width >= 1100 ? `${content}\nTyped meanwhile` : content);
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
  const notes = panel.getByRole("textbox", { name: "Notas", exact: true });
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
  await page.getByRole("navigation", { name: "Navegación principal" }).getByRole("button", { name: "Lista de deseos" }).click();
  await expect(page).toHaveURL(/tab=wishlist/);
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
  const notes = dialog.getByRole("textbox", { name: "Notas", exact: true });
  await expect(page.locator(".modal-overlay")).toBeVisible();
  await expect(notes).toHaveValue("Previous notebook note");
  await notes.fill("Draft");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Cuaderno" }).getByRole("textbox", { name: "Notas", exact: true })).toHaveValue("Draft");
});

test("a game can be searched and added while the notes stay open beside it", async ({ page }) => {
  const long = Array.from({ length: 80 }, (_, line) => `Line ${line}`).join("\n");
  const state = await mockApp(page, long);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library&year=all");
  const panel = page.getByRole("complementary", { name: "Cuaderno" });
  const notes = panel.getByRole("textbox", { name: "Notas", exact: true });
  const scroller = panel.locator(".notebook-page");
  const scrollNotes = async () => {
    const before = await scroller.evaluate((node) => node.scrollTop);
    await notes.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(() => scroller.evaluate((node) => node.scrollTop)).toBeGreaterThan(before);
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
  const notes = notebook(page).getByRole("textbox", { name: "Notas", exact: true });
  await expect(notes).toHaveValue("Future game\nUnlisted game");
  // Opening checks both stores for the noted games.
  await expect.poll(() => searches.length).toBe(4);
  searches.length = 0;
  const openSearch = page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true });
  const query = page.getByRole("searchbox", { name: "Buscar en todos mis juegos", exact: true });
  const start = page.getByRole("dialog", { name: "¿Cómo querés cargar el juego?" });
  const editor = page.getByRole("dialog", { name: "Agregar un juego" });
  const title = editor.getByLabel("Nombre del juego", { exact: true });

  await openSearch.click();
  await query.fill("Future game");
  await page.screenshot({ path: join(tmpdir(), "notes-stores-link.png"), animations: "disabled" });
  await page.locator("[data-search-add]").click();
  await expect(start.getByRole("button", { name: /Future game/ })).toBeVisible();
  await expect(notes).toBeVisible();
  await page.screenshot({ path: join(tmpdir(), "notes-stores.png"), animations: "disabled" });
  await start.getByRole("button", { name: /Future game/ }).click();
  await expect(editor.getByRole("heading", { name: "Future game", exact: true })).toBeVisible();
  await expect(notes).toBeVisible();
  await editor.getByRole("button", { name: "Guardar en Próximos" }).click();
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
