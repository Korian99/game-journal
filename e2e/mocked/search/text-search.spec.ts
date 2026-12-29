import { expect, test, type Page } from "@playwright/test";
import { emptyRecord } from "@/lib/types";

const uuid = (prefix: number, n: number) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const game = (n: number, title: string, more: object) => ({
  ...emptyRecord, id: uuid(2, n), gameId: uuid(3, n), title, status: "completed", period: "2026", updated_at: "2026-12-01T12:00:00Z", ...more,
});
const records = [
  game(1, "The Legend of Zelda", {}),
  game(2, "Tunic", { reason: "Me recordó al primer Zelda, cuando no entendías nada." }),
  game(3, "Hades II", { review_details: "Volví después de terminar Zelda." }),
  game(4, "Okami", { status: "wishlist", reason: "Dicen que es el mejor Zelda sin Zelda" }),
];
const note = (n: number, entry: number, text: string) => ({
  id: uuid(5, n), entry_id: uuid(2, entry), played_on: `2026-12-${10 + n}`, note: text, hours: null, created_at: "2026-12-14T22:00:00Z",
});
const sessions = [note(1, 2, "Desbloqueé el gancho, como en Zelda."), note(2, 4, "Probé la demo: muy Zelda.")];

async function openSearch(page: Page, query: string, address = "./?tab=statistics") {
  const state = { failures: 0 };
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    const now = new Date().toISOString();
    if (url.pathname === "/api/sessions") {
      if (state.failures-- > 0) return route.fulfill({ status: 503, json: { error: "No", code: "TEMPORARY" } });
      const entry = url.searchParams.get("entry");
      return route.fulfill({ json: { sessions: sessions.filter((one) => !entry || one.entry_id === entry) } });
    }
    const responses: Record<string, unknown> = {
      "/api/records": { records, member: { display_name: "Mateo", role: "member" } },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: now },
      "/api/backups": { checkedAt: now, latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: responses[url.pathname] ?? [] });
  });
  if (query === "gancho") state.failures = 1;
  await page.goto(address);
  await page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true }).click();
  await page.getByRole("searchbox", { name: "Buscar en todos mis juegos" }).fill(query);
}
const texts = (page: Page) => page.getByRole("region", { name: "En tus textos" });
const detail = (page: Page) => page.getByRole("region", { name: "Detalle del juego" });

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const)
  test(`the search finds what you wrote, below the games (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openSearch(page, "zelda");
    const dialog = page.getByRole("dialog", { name: "Buscar en todos mis juegos" });
    await expect(dialog.getByRole("button", { name: /Abrir partida/ })).toHaveCount(1);
    await expect(texts(page).getByRole("button")).toHaveText([
      /Hades II\s*Comentarios adicionales\s*Volví después de terminar Zelda\./,
      /Okami\s*Por qué/,
      /Okami\s*Sesión del 12 dic/,
      /Tunic\s*Por qué/,
      /Tunic\s*Sesión del 11 dic/,
    ]);
    await expect(texts(page).locator("mark").first()).toHaveText("Zelda");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // A text opens the game's page, and a session opens it on Sesiones.
    await texts(page).getByRole("button", { name: /Hades II/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(detail(page)).toContainText("Hades II");
    await expect(page.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true }).click();
    await page.getByRole("searchbox", { name: "Buscar en todos mis juegos" }).fill("zelda gancho");
    await texts(page).getByRole("button", { name: /Tunic.*Sesión/ }).click();
    await expect(page.getByRole("tab", { name: "Sesiones" })).toHaveAttribute("aria-selected", "true");
    await expect(detail(page)).toContainText("Desbloqueé el gancho");

    // Also when that page is already open on another tab.
    await page.getByRole("tab", { name: "Resumen" }).click();
    await expect(page.getByRole("tab", { name: "Resumen" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true }).click();
    await page.getByRole("searchbox", { name: "Buscar en todos mis juegos" }).fill("gancho");
    await texts(page).getByRole("button").click();
    await expect(page.getByRole("tab", { name: "Sesiones" })).toHaveAttribute("aria-selected", "true");
  });

test("a wished game shows in its list, and its sessions in the full form", async ({ page }) => {
  await openSearch(page, "mejor zelda");
  await texts(page).getByRole("button", { name: /Okami/ }).click();
  await expect(page).toHaveURL(new RegExp("tab=wishlist.*entry=" + uuid(2, 4)));
  await page.getByRole("button", { name: "Buscar en todos mis juegos", exact: true }).click();
  await page.getByRole("searchbox", { name: "Buscar en todos mis juegos" }).fill("demo");
  await texts(page).getByRole("button", { name: /Okami/ }).click();
  await expect(page.getByRole("tab", { name: "Sesiones" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Sesiones anotadas")).toContainText("Probé la demo");
});

test("sessions that can't be read can be tried again", async ({ page }) => {
  await openSearch(page, "gancho");
  const dialog = page.getByRole("dialog", { name: "Buscar en todos mis juegos" });
  await expect(dialog.getByRole("alert")).toContainText("No se pudo buscar en tus sesiones.");
  await dialog.getByRole("button", { name: "Reintentar" }).click();
  await expect(texts(page).getByRole("button")).toHaveCount(1);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
});
