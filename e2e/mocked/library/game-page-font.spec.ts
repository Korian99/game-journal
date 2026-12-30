import { expect, test } from "@playwright/test";
import { emptyRecord } from "@/lib/types";

const id = "20000000-0000-4000-8000-000000000001";
const game = {
  ...emptyRecord,
  id,
  gameId: "30000000-0000-4000-8000-000000000001",
  title: "Hollow Knight: Silksong",
  rating: 93,
  status: "completed",
  platforms: "Switch 2",
  period: "2026",
  started: "2026-12-02",
  finished: "2026-12-20",
  hours: 38,
  reminder: "Volver a Campanaria.",
  impression: "Difícil, pero nunca injusto.",
  reason: "El movimiento de Hornet.",
  review_details: "La segunda mitad me gustó más.",
};
const similar = { ...game, id: "20000000-0000-4000-8000-000000000002", gameId: "30000000-0000-4000-8000-000000000002", title: "Hades II", rating: 91 };
const session = { id: "50000000-0000-4000-8000-000000000001", entry_id: id, played_on: "2026-12-14", note: "Encontré el doble salto.", hours: 3, created_at: "2026-12-14T22:00:00Z" };

test("every tab of a game's page uses the same font", async ({ page }) => {
  const now = new Date().toISOString();
  await page.route("**/api/**", (route) => {
    const responses: Record<string, unknown> = {
      "/api/records": { records: [game, similar], member: { role: "member", display_name: "Mateo" } },
      "/api/sessions": { sessions: [session] },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: now },
    };
    return route.fulfill({ json: responses[new URL(route.request().url()).pathname] ?? [] });
  });
  await page.goto(`./?tab=library&year=all&detail=${id}`);
  const gamePage = page.getByRole("region", { name: "Detalle del juego" });
  for (const name of ["Resumen", "Sesiones", "Principal", "Más"]) {
    const tab = gamePage.getByRole("tab", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    if (name === "Sesiones") await expect(gamePage.getByText(session.note)).toBeVisible();
    // Everything is checked, hidden or not, so that a field that opens later counts too.
    const others = await gamePage.evaluate((root) =>
      [root, ...root.querySelectorAll("*")]
        .filter((node) => !node.closest("svg") && !getComputedStyle(node).fontFamily.startsWith('"Patrick Hand"'))
        .map((node) => `${node.tagName}.${node.className}: ${getComputedStyle(node).fontFamily}`),
    );
    expect(others, name).toEqual([]);
  }
  expect(await page.evaluate(() => [...document.fonts].some((font) => font.family.includes("Patrick Hand") && font.status === "loaded"))).toBe(true);
  // The rest of the app keeps its own font.
  await expect(page.locator("body")).toHaveCSS("font-family", /Trebuchet MS/);
});
