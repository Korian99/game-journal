import { expect, test } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { mockMemberAppearance } from "../support/mock-member-appearance";
import { openSettingsModule } from "../support/open-settings-module";

test("palettes apply from Configuración and persist per member in both modes", async ({ page }, testInfo) => {
  let memberId = "10000000-0000-4000-8000-000000000001";
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records") {
      return route.fulfill({ json: { records: [], member: { id: memberId, role: "member", display_name: "Fixture" } } });
    }
    if (path === "/api/sharing") {
      return route.fulfill({ json: { shared: [], members: [], grants: [] } });
    }
    return route.fulfill({ json: [] });
  });
  await mockMemberAppearance(page, () => memberId);
  const appearance = page.getByRole("heading", { name: "Apariencia", exact: true });
  const card = (name: string) => page.getByRole("button", { name, exact: true });
  const advanced = page.getByText("Avanzado: elegir cada color a mano");
  const apply = card("Aplicar colores");
  const shell = page.locator(".app-shell");
  const pageBackground = page.locator(".main");
  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Apariencia");
  await expect(appearance).toBeVisible();
  await expect(card("Cuaderno")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: /De la portada/ })).toHaveCount(0);
  await card("Bosque").click();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(16, 35, 26)");
  await expect(card("Bosque")).toHaveAttribute("aria-pressed", "true");

  await advanced.click();
  await expect(apply).toHaveCount(0);
  await page.getByLabel("Texto", { exact: true }).fill("#10231a");
  await expect(page.getByText("Elegí un color de texto que contraste más")).toBeVisible();
  await expect(apply).toBeDisabled();
  await page.getByLabel("Fondo", { exact: true }).fill("#142118");
  await page.getByLabel("Superficies", { exact: true }).fill("#25332a");
  await page.getByLabel("Texto", { exact: true }).fill("#fafff8");
  await page.getByLabel("Acento", { exact: true }).fill("#91c9a0");
  await expect(pageBackground).toHaveCSS("background-color", "rgb(16, 35, 26)");
  await page.screenshot({ path: testInfo.outputPath("colores-oscuro-escritorio.png"), animations: "disabled", fullPage: true });
  await apply.click();
  await expect(apply).toHaveCount(0);
  await expect(pageBackground).toHaveCSS("background-color", "rgb(20, 33, 24)");
  await expect(page.locator(".sidebar")).toHaveCSS("background-color", "rgb(37, 51, 42)");
  await expect(shell).toHaveCSS("--text", "#fafff8");
  await expect(shell).toHaveCSS("--accent", "#91c9a0");
  await page.reload();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(20, 33, 24)");

  // Trying another palette does not lose the hand-made one.
  await expect(card("Tu paleta")).toHaveAttribute("aria-pressed", "true");
  await card("Océano").click();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(13, 28, 46)");
  await card("Tu paleta").click();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(20, 33, 24)");

  await card("Claro").click();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(217, 230, 207)");
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await advanced.click();
  await expect(page.getByLabel("Fondo", { exact: true })).toHaveValue("#d9e6cf");
  await page.getByLabel("Fondo", { exact: true }).fill("#ffffff");
  await card("Descartar cambios").click();
  await expect(page.getByLabel("Fondo", { exact: true })).toHaveValue("#d9e6cf");
  await expect(pageBackground).toHaveCSS("background-color", "rgb(217, 230, 207)");
  await page.screenshot({ path: testInfo.outputPath("colores-claro-movil.png"), animations: "disabled", fullPage: true });

  const originalMember = memberId;
  memberId = "10000000-0000-4000-8000-000000000002";
  await page.reload();
  await expect(appearance).toBeVisible();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(33, 28, 23)");
  memberId = originalMember;
  await page.reload();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(217, 230, 207)");
  await card("Cuaderno").click();
  await expect(pageBackground).toHaveCSS("background-color", "rgb(236, 223, 200)");
});

test("cover palettes and the Jugando ahora color are chosen in Configuración", async ({ page }) => {
  const memberId = "10000000-0000-4000-8000-000000000001";
  const coverUrl = "https://assets.nintendo.com/image/upload/palette-fixture.jpg";
  const playing = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000061",
    title: "El faro en el mar",
    cover: { provider: "nintendo", providerUrl: coverUrl },
  };
  const withoutCover = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000062",
    title: "Otro viaje sin portada",
  };
  const appearance = { mode: "dark" as const, palette: null, game: { entryId: playing.id, color: "#a46b32" } };
  const coverSample = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGNQTV9DEmIY1TCqYfhqAABYAzgQSY8ahQAAAABJRU5ErkJggg==", "base64");
  let releaseSample!: () => void;
  const heldSample = new Promise<void>((resolve) => { releaseSample = resolve; });
  await page.route(coverUrl, async (route) => {
    if (route.request().headers().origin) await heldSample;
    return route.fulfill({
      body: coverSample,
      contentType: "image/png",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records") return route.fulfill({ json: {
      records: [playing, withoutCover], member: { id: memberId, role: "member", display_name: "Fixture" },
    } });
    if (path === "/api/sharing") {
      return route.fulfill({ json: { shared: [], members: [], grants: [] } });
    }
    return route.fulfill({ json: [] });
  });
  const stored = await mockMemberAppearance(page, () => memberId);
  stored.set(memberId, appearance);

  const group = page.getByRole("group", { name: `De la portada de ${playing.title}` });
  const coverCard = group.getByRole("button", { name: "Portada", exact: true });
  const miniature = coverCard.locator(".palette-miniature");
  const gameColors = page.getByRole("group", { name: "Color de Jugando ahora" });
  const shell = page.locator(".app-shell");
  const savedPalette = () => stored.get(memberId)!.palette;

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Apariencia");
  await expect(group.getByRole("button")).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const fallback = await miniature.evaluate((node) => getComputedStyle(node).backgroundColor);
  releaseSample();
  await expect(miniature).not.toHaveCSS("background-color", fallback);
  await coverCard.click();
  await expect(coverCard).toHaveAttribute("aria-pressed", "true");
  const { dark, light } = savedPalette()!;
  await expect(shell).toHaveCSS("--bg", dark.bg);
  expect(light.bg).not.toBe(dark.bg);
  await page.reload();
  await expect(coverCard).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Tu paleta", exact: true })).toHaveCount(0);

  await gameColors.getByRole("button", { name: "Verde", exact: true }).click();
  await expect(gameColors.getByRole("button", { name: "Verde", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(stored.get(memberId)).toMatchObject({ game: { entryId: playing.id, color: "#387152" }, palette: { dark, light } });

  // The palette stays when another game is pinned, and can be chosen again.
  stored.set(memberId, { ...stored.get(memberId)!, game: { entryId: withoutCover.id, color: "#3e9c62" } });
  await page.reload();
  await expect(shell).toHaveCSS("--bg", dark.bg);
  await expect(group).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tu paleta", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(gameColors.getByRole("button", { name: "Color actual" })).toHaveAttribute("aria-pressed", "true");
  const other = page.getByRole("group", { name: `De la portada de ${withoutCover.title}` });
  await other.getByRole("button", { name: "Ambiental" }).click();
  await expect(shell).not.toHaveCSS("--bg", dark.bg);
  await page.getByRole("button", { name: "Tu paleta", exact: true }).click();
  await page.getByRole("button", { name: "Claro", exact: true }).click();
  await expect(shell).toHaveCSS("--bg", light.bg);
});
