import { expect, test } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { mockMemberAppearance } from "../support/mock-member-appearance";

const memberId = "10000000-0000-4000-8000-000000000001";
const entryId = "20000000-0000-4000-8000-000000000001";

for (const width of [1280, 390]) {
  test(`the top bar switches between the current game and the search at ${width}px`, async ({ page }, testInfo) => {
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        json: path === "/api/records"
          ? {
              records: [{
                ...emptyRecord,
                id: entryId,
                gameId: "30000000-0000-4000-8000-000000000001",
                title: "Current game",
                status: "playing",
                period: "2026",
                updated_at: "2026-11-11T10:00:00Z",
              }],
              member: { id: memberId, display_name: "Fixture", role: "member" },
            }
          : path === "/api/sharing"
            ? { shared: [], members: [], grants: [] }
            : [],
      });
    });
    const stored = await mockMemberAppearance(page, () => memberId);
    stored.set(memberId, { mode: "dark", palette: null, game: { entryId, color: "#346ab4" } });
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=library&year=all");

    const topbar = page.locator(".topbar");
    const game = topbar.getByRole("button", { name: "Jugando ahora Current game" });
    const search = topbar.getByRole("button", { name: "Buscar en todos mis juegos", exact: true });
    const toSearch = topbar.getByRole("button", { name: "Mostrar la búsqueda" });
    const toGame = topbar.getByRole("button", { name: "Mostrar el juego en curso" });
    const dialog = page.getByRole("dialog", { name: "Buscar en todos mis juegos" });

    await expect(game).toBeVisible();
    await expect(search).toHaveCount(0);
    const before = (await toSearch.boundingBox())!;
    await topbar.screenshot({ path: testInfo.outputPath("game.png") });
    await toSearch.click();
    await expect(game).toHaveCount(0);
    await expect(search.getByText("Buscar en todos mis juegos")).toBeVisible();
    await expect(toGame).toBeFocused();
    expect(await toGame.boundingBox()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await topbar.screenshot({ path: testInfo.outputPath("search.png") });

    await search.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(search).toBeFocused();

    await page.reload();
    await expect(toGame).toBeVisible();
    await expect(search).toBeVisible();
    await toGame.click();
    await expect(game).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toSearch).toBeFocused();
  });
}
