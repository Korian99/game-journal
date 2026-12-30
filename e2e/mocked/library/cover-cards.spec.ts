import { expect, test, type Page } from "@playwright/test";

const entry = {
  id: "20000000-0000-4000-8000-000000000001",
  gameId: "30000000-0000-4000-8000-000000000001",
  version: 1,
  title: "Juego en curso",
  year: 2026,
  period: "",
  status: "playing",
  device: "Switch 2",
  started: "2026-11-27",
  finished: "",
  hours: 24,
  estimated: "49 - 76 - 211",
  rating: 85,
  memorability: null,
  impression: "Muy bueno",
  reason: "Me lo prestaron",
  review_details: "Un comentario largo.",
  platforms: "Switch 2",
  ownership: "Si",
  priority: null,
  hype: "",
  reminder: "",
  kind: "played",
  source: {},
  sourceKey: "playing",
  updated_at: "2026-11-27T00:00:00Z",
};

async function mockApp(page: Page) {
  const now = new Date().toISOString();
  const responses: Record<string, unknown> = {
    "/api/records": {
      records: [
        entry,
        {
          ...entry,
          id: "20000000-0000-4000-8000-000000000002",
          gameId: "30000000-0000-4000-8000-000000000002",
          sourceKey: "done",
          title: "Juego terminado",
          status: "completed",
          finished: "2026-12-01",
        },
      ],
      member: { id: "fixture", display_name: "Fixture", role: "member" },
    },
    "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: now },
    "/api/sharing": { shared: [], members: [], grants: [] },
    "/api/backups": { checkedAt: now, latest: null, lastSuccess: null },
    "/api/notebook": { content: "", updatedAt: null },
  };
  await page.route("**/api/**", (route) =>
    route.fulfill({ json: responses[new URL(route.request().url()).pathname] ?? [] }),
  );
}

const fields = [
  "Juego en curso",
  "Switch 2",
  "Jugando",
  "85",
  "27/11/2026",
  "24 h",
  "49 - 76 - 211",
  "Terminé:",
  "Por qué",
  "Me lo prestaron",
  "Impresiones",
  "Muy bueno",
  "Comentarios adicionales",
  "Un comentario largo.",
];

test("a desktop card keeps every field of the old row at each width", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all");
  const cards = page.locator(".library-table .game-entry-group");
  const card = cards.filter({ hasText: "Juego en curso" });
  for (const width of [1600, 1280, 1000, 800]) {
    await page.setViewportSize({ width, height: 900 });
    for (const text of fields)
      await expect(card.getByText(text, { exact: true }).first()).toBeVisible();
    // Nothing may stick out of the card or sit on top of another cell.
    const problems = await card.evaluate((node) => {
      const outer = node.getBoundingClientRect();
      const cells = [...node.querySelectorAll("td")].map((cell) =>
        cell.getBoundingClientRect(),
      );
      return cells.filter(
        (a, index) =>
          a.right > outer.right + 1 ||
          a.bottom > outer.bottom + 1 ||
          cells.some(
            (b, other) =>
              other > index &&
              a.left < b.right - 1 &&
              b.left < a.right - 1 &&
              a.top < b.bottom - 1 &&
              b.top < a.bottom - 1,
          ),
      ).length;
    });
    expect(problems, `cells out of place at ${width}px`).toBe(0);
  }
});

test("only the game being played compares its hours with the estimates", async ({ page }) => {
  await mockApp(page);
  for (const [width, selector] of [
    [1280, ".library-table .game-entry-group"],
    [390, ".notebook-entry-card"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./?tab=library&year=all");
    const cards = page.locator(selector);
    await expect(cards).toHaveCount(2);
    const playing = cards.filter({ hasText: "Juego en curso" });
    await expect(playing.locator(".hours-bar")).toBeVisible();
    await expect(playing.locator(".hours-bar u")).toHaveCount(2);
    await expect(
      cards.filter({ hasText: "Juego terminado" }).locator(".hours-bar"),
    ).toHaveCount(0);
  }
});

test("every field on the game page opens its editor without leaving the page", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all&detail=" + entry.id);
  const sheet = page.locator(".notebook-book-editor");
  // This game has no cover, so the photo shows its first letter.
  await expect(page.locator(".library-notebook-cover")).toHaveAttribute("data-initial", "J");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const field of [
      "title", "device", "status", "rating", "started", "hours", "estimated",
      "reminder", "finished", "impression", "reason", "review_details",
    ]) {
      await page.locator(".library-notebook-page .inline-" + field).click();
      const editor = page.locator(".library-notebook-page .inline-editor");
      await expect(editor).toBeVisible();
      const [outer, inner] = await Promise.all([sheet.boundingBox(), editor.boundingBox()]);
      expect(inner!.x, field + " at " + width).toBeGreaterThanOrEqual(outer!.x);
      expect(inner!.x + inner!.width, field + " at " + width).toBeLessThanOrEqual(
        outer!.x + outer!.width,
      );
      await page.keyboard.press("Escape");
      await expect(editor).toHaveCount(0);
    }
  }
});

test("the score is edited in place from the card", async ({ page }) => {
  await mockApp(page);
  await page.goto("./?tab=library&year=all");
  const card = page
    .locator(".library-table .game-entry-group")
    .filter({ hasText: "Juego en curso" });
  await card.getByRole("button", { name: "Editar Reseña de Juego en curso" }).click();
  const input = card.getByRole("spinbutton", { name: "Reseña" });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("85");
  await page.keyboard.press("Escape");
  await expect(
    card.getByRole("button", { name: "Editar Reseña de Juego en curso" }),
  ).toBeFocused();
});

test("the score mark stays in place while its number is edited", async ({ page }) => {
  await mockApp(page);
  const places = [
    ["./?tab=library&year=all", 1280, ".library-table .game-entry-group"],
    ["./?tab=library&year=all", 800, ".library-table .game-entry-group"],
    ["./?tab=journal&year=all", 1280, ".journal-table .game-entry-group"],
    ["./?tab=library&year=all&detail=" + entry.id, 1280, ".library-notebook-page"],
    ["./?tab=library&year=all&detail=" + entry.id, 390, ".library-notebook-page"],
  ] as const;
  for (const [url, width, selector] of places) {
    const place = url + " at " + width;
    await page.setViewportSize({ width, height: 900 });
    await page.goto(url);
    const root = page.locator(selector).filter({ hasText: "Juego en curso" });
    const mark = root.locator(".review-mark");
    const title = root.getByText("Juego en curso", { exact: true });
    await mark.scrollIntoViewIfNeeded();
    const before = [await mark.boundingBox(), await title.boundingBox()];
    await mark.click();
    const input = mark.getByRole("spinbutton", { name: "Reseña" });
    await expect(input, place).toBeFocused();
    const after = [await mark.boundingBox(), await title.boundingBox()];
    for (const [index, box] of before.entries())
      for (const side of ["x", "y", "width", "height"] as const)
        expect(Math.abs(after[index]![side] - box![side]), place + " " + side).toBeLessThan(1);
    // Both buttons can be reached; a trial click fails if something covers them.
    await root.getByRole("button", { name: "Guardar celda" }).click({ trial: true });
    // Pressing the rest of the mark keeps typing in it.
    await mark.getByText("/100").click();
    await expect(input, place).toBeFocused();
    await input.fill("100");
    expect(await input.evaluate((node) => node.scrollWidth <= node.clientWidth), place).toBe(true);
    await root.getByRole("button", { name: "Cancelar celda" }).click();
    await expect(mark, place).toHaveText("85/100");
  }
});
