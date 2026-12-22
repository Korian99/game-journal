import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JournalEntry } from "../../src/lib/journal/journal-types";
import { emptyRecord } from "../../src/lib/types";
import { openFullGame } from "./open-full-game";

const entryId = "20000000-0000-4000-8000-000000000001";
const game: JournalEntry = {
  ...emptyRecord,
  id: entryId,
  gameId: "30000000-0000-4000-8000-000000000001",
  title: "Hollow Knight: Silksong",
  status: "playing",
  platforms: "Switch 2",
  period: "2026",
  started: "2026-12-02",
  hours: 14,
  updated_at: "2026-12-16T10:00:00Z",
};

type Session = {
  id: string;
  entry_id: string;
  played_on: string;
  note: string;
  hours: number | null;
  created_at: string;
};

async function mockApp(page: Page, records: JournalEntry[] = [game]) {
  const state = {
    sessions: [
      { id: "50000000-0000-4000-8000-000000000001", entry_id: entryId, played_on: "2026-12-14", note: "Encontré el doble salto.", hours: 3, created_at: "2026-12-14T22:00:00Z" },
      { id: "50000000-0000-4000-8000-000000000002", entry_id: entryId, played_on: "2026-12-02", note: "Empecé. El primer jefe me mató 8 veces.", hours: null, created_at: "2026-12-02T22:00:00Z" },
    ] as Session[],
    writes: [] as { method: string; body: unknown; url: string }[],
    recordWrites: 0,
    saveRecords: false,
    sessionFailures: 0,
  };
  let next = 10;
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/sessions") {
      const method = request.method();
      if (method === "GET") {
        expect(url.searchParams.get("entry")).toBe(entryId);
        return route.fulfill({ json: { sessions: state.sessions } });
      }
      const body = request.postData() ? request.postDataJSON() : null;
      state.writes.push({ method, body, url: url.search });
      if (state.sessionFailures > 0) {
        state.sessionFailures -= 1;
        return route.fulfill({ status: 503, json: { error: "Sesiones no disponibles.", code: "TEMPORARY" } });
      }
      if (method === "POST") {
        const input = body as Omit<Session, "id" | "created_at" | "entry_id"> & { entryId: string };
        const session: Session = {
          id: `50000000-0000-4000-8000-0000000000${next++}`,
          entry_id: input.entryId,
          played_on: input.played_on,
          note: input.note,
          hours: input.hours,
          created_at: new Date().toISOString(),
        };
        state.sessions.push(session);
        return route.fulfill({ json: { session } });
      }
      if (method === "PATCH") {
        const input = body as Session;
        const index = state.sessions.findIndex((item) => item.id === input.id);
        state.sessions[index] = { ...state.sessions[index], ...input };
        return route.fulfill({ json: { session: state.sessions[index] } });
      }
      const id = url.searchParams.get("id");
      state.sessions = state.sessions.filter((item) => item.id !== id);
      return route.fulfill({ json: { ok: true } });
    }
    if (url.pathname === "/api/records" && request.method() === "POST") {
      state.recordWrites += 1;
      if (state.saveRecords) {
        const input = request.postDataJSON() as JournalEntry;
        const record = { ...input, updated_at: new Date().toISOString() };
        records = records.map((item) => (item.id === record.id ? record : item));
        return route.fulfill({ json: { id: record.id, gameId: record.gameId, record } });
      }
      return route.fulfill({ status: 500, json: { error: "unexpected" } });
    }
    const responses: Record<string, unknown> = {
      "/api/records": { records, member: { display_name: "Mateo", role: "member" } },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() },
      "/api/sharing": { shared: [], members: [], grants: [] },
      "/api/backups": { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: responses[url.pathname] ?? [] });
  });
  return state;
}

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`the game page keeps a timeline of play sessions (${name})`, async ({ page }) => {
    const state = await mockApp(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./?tab=library&year=all&detail=" + entryId);
    await expect(
      page.getByRole("tablist", { name: "Secciones del juego" }).getByRole("tab"),
    ).toHaveText(["Resumen", "Sesiones", "Principal", "Más"]);
    await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
    const panel = page.getByRole("tabpanel", { name: "Sesiones" });
    const list = panel.getByRole("list", { name: "Sesiones anotadas" });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await expect(panel.getByText("2 sesiones · 3 h anotadas")).toBeVisible();

    const form = panel.getByRole("form", { name: "Nueva sesión" });
    await form.getByLabel("Fecha").fill("2026-12-16");
    await form.getByLabel("¿Qué pasó hoy?").fill("Le gané a la Última Juez al quinto intento");
    await form.getByLabel("Horas").fill("2,5");
    await form.getByRole("button", { name: "Agregar" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect(list.getByRole("listitem").first()).toContainText("Le gané a la Última Juez");
    await expect(list.getByRole("listitem").first()).toContainText("2,5 h");
    await expect(panel.getByText("3 sesiones · 5,5 h anotadas")).toBeVisible();
    await expect(form.getByLabel("¿Qué pasó hoy?")).toHaveValue("");
    await expect(form.getByLabel("Fecha")).toHaveValue("2026-12-16");
    expect(state.writes[0]).toMatchObject({
      method: "POST",
      body: { entryId, played_on: "2026-12-16", note: "Le gané a la Última Juez al quinto intento", hours: 2.5 },
    });
    // Hs. jugadas and the rest of the entry are not touched.
    expect(state.recordWrites).toBe(0);
    await page.screenshot({ path: join(tmpdir(), `play-sessions-${name}.png`), fullPage: true, animations: "disabled" });

    // A note is required, and the hours must be a number.
    await form.getByLabel("Horas").fill("mucho");
    await form.getByRole("button", { name: "Agregar" }).click();
    await expect(panel.getByRole("alert")).toHaveText("Escribí qué pasó en la sesión.");
    await form.getByLabel("¿Qué pasó hoy?").fill("Algo");
    await form.getByRole("button", { name: "Agregar" }).click();
    await expect(panel.getByRole("alert")).toContainText("Escribí las horas como número");
    expect(state.writes).toHaveLength(1);

    await panel.getByRole("button", { name: "Editar sesión del 14 dic" }).click();
    const edit = panel.getByRole("form", { name: "Editar sesión" });
    await edit.getByLabel("¿Qué pasó?").fill("Encontré el doble salto en la campana.");
    await edit.getByRole("button", { name: "Guardar sesión" }).click();
    await expect(list).toContainText("Encontré el doble salto en la campana.");
    expect(state.writes[1]).toMatchObject({ method: "PATCH", body: { note: "Encontré el doble salto en la campana.", hours: 3 } });

    await panel.getByRole("button", { name: "Borrar sesión del 2 dic" }).click();
    await panel.getByRole("button", { name: "Borrar", exact: true }).click();
    await expect(list.getByRole("listitem")).toHaveCount(2);
    expect(state.writes[2]).toMatchObject({ method: "DELETE" });
  });
}

test("sessions can be written for a game in any list", async ({ page }) => {
  await mockApp(page, [{ ...game, status: "wishlist", started: "", hours: null }]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=wishlist");
  await openFullGame(page, "Hollow Knight: Silksong");
  const tab = page.getByRole("tab", { name: "Sesiones", exact: true });
  await tab.click();
  await expect(page.getByRole("form", { name: "Nueva sesión" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar entrada" })).toHaveCount(0);
});

test("a new game has no Sesiones tab until it is saved", async ({ page }) => {
  await mockApp(page, []);
  await page.goto("./?tab=library");
  await page.getByRole("button", { name: /^Agregar( juego)?$/ }).click();
  await page.getByRole("button", { name: "Completar manualmente" }).click();
  await expect(page.getByRole("tab", { name: "Principal" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Sesiones" })).toHaveCount(0);
});

test("the full form keeps its tabs on one row on a phone", async ({ page }) => {
  await mockApp(page, [{ ...game, status: "wishlist" }]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("./?tab=wishlist");
  await openFullGame(page, "Hollow Knight: Silksong");
  const tabs = page.getByRole("tablist", { name: "Secciones del juego" }).getByRole("tab");
  await expect(tabs).toHaveCount(5);
  const tops = await tabs.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
  await expect(page.getByRole("form", { name: "Nueva sesión" })).toBeVisible();
  await page.screenshot({ path: join(tmpdir(), "play-sessions-modal-phone.png"), animations: "disabled" });
});

test("the game page tabs fit on a phone", async ({ page }) => {
  await mockApp(page);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  const tabs = page.getByRole("tablist", { name: "Secciones del juego" });
  await expect(tabs.getByRole("tab")).toHaveCount(4);
  const list = await tabs.boundingBox();
  const last = await tabs.getByRole("tab", { name: "Más", exact: true }).boundingBox();
  expect(last!.x + last!.width).toBeLessThanOrEqual(list!.x + list!.width + 0.5);
});

test("leaving a game asks before losing a typed session", async ({ page }) => {
  const state = await mockApp(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=library&year=all");
  const menu = page.getByRole("navigation", { name: "Navegación principal" });
  await menu.getByRole("button", { name: "Estadísticas" }).click();
  await menu.getByRole("button", { name: "Biblioteca" }).click();
  await page.getByRole("button", { name: "Ver detalles de " + game.title, exact: true }).click();
  const back = page.getByRole("button", { name: "← Biblioteca" });
  const discard = page.getByRole("dialog", { name: "Descartar cambios" });
  const refused = page.getByText("Guardá o borrá la sesión que escribiste antes de salir de la ficha.");
  const note = page.getByRole("textbox", { name: "¿Qué pasó hoy?" });
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });

  // Changing only the date, which is filled in from the start, is not a session.
  await tab("Sesiones").click();
  await page.getByRole("form", { name: "Nueva sesión" }).getByLabel("Fecha").fill("2026-12-15");
  await back.click();
  await expect(page.locator(".game-page")).toHaveCount(0);

  await page.getByRole("button", { name: "Ver detalles de " + game.title, exact: true }).click();
  await tab("Sesiones").click();
  await note.fill("Llegué a la Ciudadela");
  // The rest of the game page stays usable, and the text stays typed.
  await tab("Resumen").click();
  await expect(page.locator(".inline-value").first()).toBeEnabled();
  await back.click();
  await expect(discard).toContainText("Tenés una sesión sin guardar.");
  await page.screenshot({ path: join(tmpdir(), "play-sessions-discard.png"), animations: "disabled" });
  await discard.getByRole("button", { name: "Seguir editando" }).click();
  await tab("Sesiones").click();
  await expect(note).toHaveValue("Llegué a la Ciudadela");

  // Other ways out are refused while it is there.
  await menu.getByRole("button", { name: "Estadísticas" }).click();
  await expect(refused).toBeVisible();
  await expect(refused).toHaveCount(0);
  await page.goBack();
  await expect(refused).toBeVisible();
  await expect(note).toHaveValue("Llegué a la Ciudadela");

  await back.click();
  await discard.getByRole("button", { name: "Descartar cambios" }).click();
  await expect(page.locator(".game-page")).toHaveCount(0);
  await page.getByRole("button", { name: "Ver detalles de " + game.title, exact: true }).click();
  await tab("Sesiones").click();
  await expect(note).toHaveValue("");
  expect(state.writes).toHaveLength(0);
});

test("a session being edited is not lost either", async ({ page }) => {
  const state = await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + entryId);
  await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
  const panel = page.getByRole("tabpanel", { name: "Sesiones" });
  const edit = panel.getByRole("form", { name: "Editar sesión" });
  const back = page.getByRole("button", { name: "← Biblioteca" });
  await panel.getByRole("button", { name: "Editar sesión del 14 dic" }).click();
  await edit.getByLabel("¿Qué pasó?").fill("Encontré el doble salto y el mapa.");

  // Another session does not take its place.
  await panel.getByRole("button", { name: "Editar sesión del 2 dic" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Guardá o cancelá la sesión que estás editando.");
  await back.click();
  const discard = page.getByRole("dialog", { name: "Descartar cambios" });
  await discard.getByRole("button", { name: "Seguir editando" }).click();
  await expect(edit.getByLabel("¿Qué pasó?")).toHaveValue("Encontré el doble salto y el mapa.");
  await edit.getByRole("button", { name: "Guardar sesión" }).click();
  await expect(panel).toContainText("Encontré el doble salto y el mapa.");
  expect(state.writes).toHaveLength(1);

  // An edit that changed nothing does not hold anyone back.
  await panel.getByRole("button", { name: "Editar sesión del 2 dic" }).click();
  await back.click();
  await expect(page.locator(".game-page")).toHaveCount(0);
});

for (const [name, embedded] of [["game page", true], ["full form", false]] as const) {
  test(`saving the entry from the ${name} also saves a typed session`, async ({ page }) => {
    const state = await mockApp(page, [embedded ? game : { ...game, status: "wishlist", started: "", hours: null }]);
    state.saveRecords = true;
    await page.setViewportSize({ width: 1280, height: 900 });
    if (embedded) await page.goto("./?tab=library&year=all&detail=" + entryId);
    else {
      await page.goto("./?tab=wishlist");
      await openFullGame(page, game.title);
    }
    const tab = (label: string) => page.getByRole("tab", { name: label, exact: true });
    const note = page.getByRole("textbox", { name: "¿Qué pasó hoy?" });
    const hours = page.getByRole("form", { name: "Nueva sesión" }).getByLabel("Horas");
    const platforms = page.getByRole("textbox", { name: "Editar plataformas" });
    const save = page.getByRole("button", { name: "Guardar entrada" });
    const alert = page.getByRole("tabpanel", { name: "Sesiones" }).getByRole("alert");

    // A session that cannot be saved is shown, and the entry waits for it.
    await tab("Sesiones").click();
    await hours.fill("1,5");
    await tab("Principal").click();
    await platforms.fill("Switch 2; PC");
    await save.click();
    await expect(alert).toHaveText("Escribí qué pasó en la sesión.");
    await note.fill("Llegué a la Ciudadela");
    state.sessionFailures = 1;
    await tab("Principal").click();
    await save.click();
    await expect(alert).toHaveText("Sesiones no disponibles.");
    expect(state.recordWrites).toBe(0);
    state.writes.length = 0;

    await tab("Principal").click();
    await expect(platforms).toHaveValue("Switch 2; PC");
    await save.click();
    await expect(page.getByText("Entrada guardada.")).toBeVisible();
    expect(state.recordWrites).toBe(1);
    expect(state.writes).toMatchObject([
      { method: "POST", body: { entryId, note: "Llegué a la Ciudadela", hours: 1.5 } },
    ]);
    if (!embedded) {
      await expect(save).toHaveCount(0);
      return;
    }
    await tab("Sesiones").click();
    await expect(page.getByRole("list", { name: "Sesiones anotadas" })).toContainText("Llegué a la Ciudadela");
    await expect(note).toHaveValue("");
  });
}
