import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { mockMemberAppearance } from "../support/mock-member-appearance";

const memberId = "10000000-0000-4000-8000-000000000001";
const pinned = {
  ...emptyRecord,
  id: "20000000-0000-4000-8000-000000000061",
  title: "Final Fantasy VI",
  status: "playing",
  period: "2026",
};
const other = {
  ...emptyRecord,
  id: "20000000-0000-4000-8000-000000000062",
  title: "Celeste",
  status: "completed",
  period: "2026",
};

/** The app with Final Fantasy VI already chosen as "Jugando ahora". */
async function openApp(
  page: Page,
  address = "./?tab=library&year=all",
  title = pinned.title,
) {
  const state = { sessions: [] as object[], writes: [] as unknown[], failures: 0 };
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/sessions") {
      if (route.request().method() === "GET")
        return route.fulfill({ json: { sessions: state.sessions } });
      const { entryId, ...values } = route.request().postDataJSON();
      state.writes.push({ entryId, ...values });
      if (state.failures-- > 0)
        return route.fulfill({
          status: 503,
          json: { error: "Sesiones no disponibles.", code: "TEMPORARY" },
        });
      const session = {
        id: `50000000-0000-4000-8000-00000000000${state.writes.length}`,
        entry_id: entryId,
        ...values,
        created_at: new Date().toISOString(),
      };
      state.sessions.push(session);
      return route.fulfill({ json: { session } });
    }
    const responses: Record<string, unknown> = {
      "/api/records": {
        records: [{ ...pinned, title }, other],
        member: { id: memberId, display_name: "Mateo", role: "member" },
      },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() },
      "/api/backups": { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: responses[pathname] ?? [] });
  });
  const appearance = await mockMemberAppearance(page, () => memberId);
  appearance.set(memberId, {
    mode: "dark",
    palette: null,
    game: { entryId: pinned.id, color: "#2567ac" },
  });
  await page.goto(address);
  return state;
}

const pencil = (page: Page) =>
  page.getByRole("button", { name: "Anotar sesión de Final Fantasy VI" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Anotar sesión" });
const note = (page: Page) => panel(page).getByLabel("¿Qué pasó hoy?");
const today = (page: Page) =>
  page.evaluate(() => {
    const now = new Date();
    const two = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`a session is noted from Jugando ahora (${name})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    const state = await openApp(page);
    await pencil(page).click();
    await expect(panel(page)).toContainText("Final Fantasy VI");
    await expect(note(page)).toBeFocused();
    await expect(panel(page).getByLabel("Fecha")).toHaveValue(await today(page));
    const bounds = (await panel(page).boundingBox())!;
    if (name === "phone") {
      expect(Math.round(bounds.y + bounds.height)).toBe(800);
      expect(bounds.width).toBeGreaterThan(width - 30);
    } else {
      const bar = (await page.locator(".now-playing").boundingBox())!;
      expect(Math.round(bounds.x)).toBe(Math.round(bar.x));
      expect(bounds.y).toBeGreaterThan(bar.y + bar.height);
      // The page behind stays visible and usable.
      await expect(page.locator(".modal-overlay")).toHaveCount(0);
      // It wears the diary's colors, although it is drawn outside its container.
      const surface = (selector: string) =>
        page.locator(selector).evaluate((node) => getComputedStyle(node).getPropertyValue("--surface"));
      expect(await surface(".anchored-dialog")).toBe(await surface(".notebook-app"));
    }
    await note(page).fill("Llegué a la ópera");
    await panel(page).getByLabel("Horas").fill("1,5");
    await page.screenshot({ path: testInfo.outputPath(`anotar-sesion-${name}.png`), animations: "disabled" });
    await panel(page).getByRole("button", { name: "Agregar" }).click();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.getByText("Sesión de Final Fantasy VI agregada.")).toBeVisible();
    await expect(pencil(page)).toBeFocused();
    expect(state.writes).toEqual([
      { entryId: pinned.id, played_on: await today(page), note: "Llegué a la ópera", hours: 1.5 },
    ]);
  });
}

test("a session noted from the bar shows in the open Sesiones tab of that game only", async ({ page }) => {
  await openApp(page, `./?tab=library&year=all&detail=${pinned.id}`);
  await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
  const tab = page.getByRole("tabpanel", { name: "Sesiones" });
  await expect(tab.getByRole("listitem")).toHaveCount(0);
  await pencil(page).click();
  await note(page).fill("Jefe final");
  await note(page).press("Enter");
  await expect(tab.getByRole("listitem")).toHaveCount(1);
  await expect(tab.getByRole("listitem")).toContainText("Jefe final");

  await page.getByRole("button", { name: "← Biblioteca" }).click();
  await page.getByRole("button", { name: "Ver detalles de Celeste" }).click();
  await page.route("**/api/sessions?*", (route) => route.fulfill({ json: { sessions: [] } }));
  await page.getByRole("tab", { name: "Sesiones", exact: true }).click();
  await pencil(page).click();
  await note(page).fill("Epílogo");
  await panel(page).getByRole("button", { name: "Agregar" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("tabpanel", { name: "Sesiones" }).getByRole("listitem")).toHaveCount(0);
});

test("the panel closes on its own only while nothing is typed", async ({ page }) => {
  await openApp(page);
  await pencil(page).click();
  await page.getByRole("complementary").getByText("Mateo").click();
  await expect(panel(page)).toHaveCount(0);
  await pencil(page).click();
  await expect(panel(page)).toBeVisible();
  await pencil(page).click();
  await expect(panel(page)).toHaveCount(0);
  await pencil(page).click();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(pencil(page)).toBeFocused();

  await pencil(page).click();
  await note(page).fill("Sin terminar");
  await page.getByRole("complementary").getByText("Mateo").click();
  await pencil(page).click();
  await expect(note(page)).toHaveValue("Sin terminar");
  await note(page).press("Escape");
  const keep = panel(page).getByRole("button", { name: "Seguir escribiendo" });
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(note(page)).toHaveValue("Sin terminar");
  await panel(page).getByRole("button", { name: "Cerrar" }).click();
  await panel(page).getByRole("button", { name: "Descartar", exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  await pencil(page).click();
  await expect(note(page)).toHaveValue("");
});

test("Back on the phone asks before losing the session", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openApp(page);
  const address = page.url();
  await pencil(page).click();
  await note(page).fill("Sin terminar");
  await page.goBack();
  await expect(panel(page).getByRole("heading", { name: "Descartar sesión" })).toBeVisible();
  await panel(page).getByRole("button", { name: "Seguir escribiendo" }).click();
  await note(page).fill("");
  await page.goBack();
  await expect(panel(page)).toHaveCount(0);
  expect(page.url()).toBe(address);
});

test("a session that can't be saved stays written", async ({ page, context }) => {
  const state = await openApp(page);
  state.failures = 1;
  await pencil(page).click();
  await panel(page).getByRole("button", { name: "Agregar" }).click();
  await expect(panel(page).getByRole("alert")).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await note(page).fill("Torre de Kefka");
  await panel(page).getByRole("button", { name: "Agregar" }).click();
  await expect(panel(page).getByRole("alert")).toHaveText("Sesiones no disponibles.");
  await expect(note(page)).toHaveValue("Torre de Kefka");
  await context.setOffline(true);
  await expect(panel(page).getByRole("button", { name: "Agregar" })).toBeDisabled();
  await context.setOffline(false);
  await panel(page).getByRole("button", { name: "Agregar" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect(state.sessions).toHaveLength(1);
});

test("the pencil fits beside a long title", async ({ page }) => {
  const title = "La montaña azul y la expedición al otro lado del glaciar";
  await openApp(page, undefined, title);
  const button = page.getByRole("button", { name: `Anotar sesión de ${title}` });
  for (const width of [1280, 900, 800, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(button).toBeVisible();
    const bounds = (await button.boundingBox())!;
    const search = (await page.locator(".topbar").getByRole("button", { name: /búsqueda/ }).boundingBox())!;
    expect(search.x).toBeGreaterThanOrEqual(bounds.x + bounds.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
