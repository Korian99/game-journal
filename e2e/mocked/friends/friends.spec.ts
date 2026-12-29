import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JournalEntry } from "@/lib/journal/journal-types";
import { emptyRecord } from "@/lib/types";

const nico = "10000000-0000-4000-8000-000000000002";
const nan = "10000000-0000-4000-8000-000000000003";
const sofi = "10000000-0000-4000-8000-000000000004";
const coverUrl = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1030300/library_600x900.jpg";
const storeUrl = "https://store.steampowered.com/app/620/Astro_Bot/";
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const yesterdayNoon = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  date.setHours(12, 0, 0, 0);
  return date.toISOString();
};

const firstPage = [
  // A post type this page doesn't know yet is skipped, not fatal.
  { kind: "future-kind", id: "70000000-0000-4000-8000-000000000001", at: minutesAgo(0.2), friendId: nico, friend: "Nico", title: "Desconocido", cover: null },
  {
    kind: "started",
    id: "20000000-0000-4000-8000-000000000009",
    at: minutesAgo(0.5),
    friendId: "10000000-0000-4000-8000-000000000001",
    friend: "Mateo",
    mine: true,
    title: "Hades II",
    cover: null,
    status: "playing",
    device: "Switch 2",
  },
  {
    kind: "session",
    id: "50000000-0000-4000-8000-000000000001",
    at: minutesAgo(1),
    friendId: nico,
    friend: "Nico",
    title: "Clair Obscur: Expedition 33",
    cover: null,
    status: "playing",
    playedOn: new Date().toISOString().slice(0, 10),
    hours: 2.5,
    note: "Llegué al segundo acto. El parry es adictivo.",
  },
  {
    kind: "review",
    id: "20000000-0000-4000-8000-000000000001",
    at: minutesAgo(2),
    friendId: nan,
    friend: "Nan",
    title: "Hollow Knight: Silksong",
    cover: coverUrl,
    status: "completed",
    rating: 92,
    reason: "Quería ver si estaba a la altura del primero.",
    comments: "Difícil pero justo, la música es una locura.",
  },
  // Same person, game and day as the review above: they join it in one card.
  {
    kind: "finished",
    id: "20000000-0000-4000-8000-000000000001",
    at: minutesAgo(2.1),
    friendId: nan,
    friend: "Nan",
    title: "Hollow Knight: Silksong",
    cover: coverUrl,
    status: "completed",
    device: "Switch 2",
    rating: 92,
  },
  {
    kind: "edit",
    id: "60000000-0000-4000-8000-000000000002",
    at: minutesAgo(2.2),
    friendId: nan,
    friend: "Nan",
    title: "Hollow Knight: Silksong",
    cover: coverUrl,
    status: "completed",
    fields: ["hours", "period"],
    changes: { hours: 31, period: "Diciembre 2026" },
  },
  {
    kind: "review",
    id: "20000000-0000-4000-8000-000000000002",
    at: yesterdayNoon(),
    friendId: nico,
    friend: "Nico",
    title: "Astro Bot",
    cover: null,
    status: "completed",
    rating: 95,
    reason: null,
    comments: null,
  },
];
const olderPage = [
  {
    kind: "edit",
    id: "60000000-0000-4000-8000-000000000001",
    at: "2026-12-02T15:00:00Z",
    friendId: nico,
    friend: "Nico",
    title: "Astro Bot",
    cover: null,
    status: "completed",
    fields: ["hours", "device", "reminder", "unknown"],
    changes: { hours: 18, device: "PS5", reminder: "Buscar los bots que faltan en el mundo de las nubes" },
  },
  {
    kind: "finished",
    id: "20000000-0000-4000-8000-000000000010",
    at: "2026-12-01T15:00:00Z",
    friendId: nan,
    friend: "Nan",
    title: "Metroid Dread",
    cover: null,
    status: "abandoned",
    device: "Switch",
    rating: 60,
  },
  {
    kind: "session",
    id: "50000000-0000-4000-8000-000000000002",
    at: "2026-11-30T22:00:00Z",
    friendId: nan,
    friend: "Nan",
    title: "Hades II",
    cover: null,
    status: "playing",
    playedOn: "2026-11-30",
    hours: null,
    note: "Primera vez que le gano a Hécate.",
  },
];

const cursor = "2026-12-02T15:00:00.123456+00:00|review|20000000-0000-4000-8000-000000000002";

async function mockApp(page: Page) {
  const state = {
    records: [] as JournalEntry[],
    firstPage: firstPage as object[],
    friends: [
      { id: nan, name: "Nan", show_reviews: true, show_sessions: true, show_details: true },
      { id: nico, name: "Nico", show_reviews: true, show_sessions: true, show_details: true },
    ],
    others: [{ id: sofi, name: "Sofi" }],
    writes: [] as { method: string; path: string; body: unknown }[],
    myName: "Mateo",
  };
  await page.route("https://shared.akamai.steamstatic.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body = request.postData() ? request.postDataJSON() : null;
    if (url.pathname === "/api/friends/feed") {
      const before = url.searchParams.get("before");
      if (before) expect(before).toBe(cursor);
      return route.fulfill({
        json: before
          ? { items: olderPage, nextBefore: null }
          : { items: state.firstPage, nextBefore: cursor },
      });
    }
    if (url.pathname === "/api/friends") {
      if (method !== "GET") state.writes.push({ method, path: url.pathname, body });
      if (method === "DELETE") {
        const gone = state.friends.find((friend) => friend.id === body.friendId)!;
        state.friends = state.friends.filter((friend) => friend.id !== body.friendId);
        state.others.push({ id: gone.id, name: gone.name });
      }
      if (method === "POST") {
        const person = state.others.find((other) => other.id === body.friendId)!;
        state.others = state.others.filter((other) => other.id !== body.friendId);
        state.friends.push({ ...person, show_reviews: true, show_sessions: true, show_details: true });
      }
      if (method === "PATCH") {
        state.friends = state.friends.map((friend) =>
          friend.id === body.friendId ? { ...friend, ...body, friendId: undefined } : friend,
        );
      }
      return route.fulfill({ json: method === "GET" ? { friends: state.friends, others: state.others } : { ok: true } });
    }
    if (url.pathname === "/api/account" && method === "PATCH") {
      state.writes.push({ method, path: url.pathname, body });
      if (!body.memberId) state.myName = body.name;
      else
        for (const list of [state.friends, state.others])
          for (const person of list) if (person.id === body.memberId) person.name = body.name;
      return route.fulfill({ json: { ok: true, name: body.name } });
    }
    if (url.pathname === "/api/records" && method === "POST") {
      const record = { ...body, id: "20000000-0000-4000-8000-000000000077", gameId: "30000000-0000-4000-8000-000000000077" };
      state.records.push(record);
      return route.fulfill({ json: { id: record.id, gameId: record.gameId, record } });
    }
    const responses: Record<string, unknown> = {
      "/api/store-search": {
        results: [{ store: "steam", title: "Astro Bot", id: "620", url: storeUrl, platform: "PC" }],
      },
      "/api/store-preview": {
        url: storeUrl,
        store: "steam",
        region: "AR",
        checkedAt: "2026-12-15T12:00:00Z",
        fields: { title: "Astro Bot", platforms: "PC", release: "2024-09-06", year: 2024 },
        quote: { status: "available", price: 2, regular: 10, currency: "USD", discount: 80 },
      },
      "/api/records": { records: state.records, member: { id: "10000000-0000-4000-8000-000000000001", display_name: state.myName, role: "admin" } },
      "/api/notifications": { items: [], unreadCount: 0, nextCursor: null, checkedAt: new Date().toISOString() },
      "/api/backups": { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null },
    };
    return route.fulfill({ json: responses[url.pathname] ?? [] });
  });
  return state;
}

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`Amigos shows friends' reviews and sessions by day (${name})`, async ({ page }) => {
    await mockApp(page);
    await page.setViewportSize({ width, height: 900 });
    // Old links to "Compartido conmigo" land here.
    await page.goto("./?tab=shared");
    await expect(page.getByRole("heading", { name: "Amigos.", level: 1 })).toBeVisible();
    const today = page.getByRole("region", { name: "Hoy" });
    await expect(today.getByRole("listitem")).toHaveCount(3);
    const mine = today.getByRole("listitem").first();
    await expect(mine).toContainText("Mateo(vos)empezó a jugar");
    await expect(mine).toContainText("Switch 2");
    await expect(today.getByRole("listitem").nth(1)).toContainText("Nico");
    await expect(today.getByRole("listitem").nth(1)).toContainText("anotó una sesión");
    await expect(today.getByRole("listitem").nth(1)).toContainText("2,5 h");
    const review = today.getByRole("listitem").nth(2);
    // One card for Nan's finish, review and edit of the same game today.
    await expect(review).toContainText("Nanterminó, reseñó y modificó");
    await expect(review.getByLabel("Puntuación: 92/100")).toHaveCount(1);
    await expect(review).toContainText("Switch 2");
    await expect(review.getByLabel("Datos modificados")).toHaveText("ModificóHs. jugadas 31 hPeríodo Diciembre 2026");
    await expect(review.getByLabel("Puntuación: 92/100")).toBeVisible();
    await expect(review).toContainText("✓ Terminado");
    await expect(review).toContainText("Quería ver si estaba a la altura del primero.");
    await expect(review).toContainText("Difícil pero justo");
    await expect(review).not.toContainText("Memorabilidad");
    await expect(review.locator("img")).toHaveAttribute("src", coverUrl);
    await expect(review.locator("img")).toBeVisible();
    await expect(page.getByRole("region", { name: "Ayer" }).getByRole("listitem")).toHaveCount(1);
    const side = page.getByRole("complementary", { name: "Tus amigos" });
    await expect(side.getByRole("heading")).toHaveText("Tus amigos · 2");
    await page.screenshot({ path: join(tmpdir(), `amigos-${name}.png`), fullPage: true, animations: "disabled" });

    await page.getByRole("button", { name: "Sesiones", exact: true }).click();
    await expect(page.locator(".friend-post")).toHaveCount(1);
    await page.getByRole("button", { name: "Reseñas", exact: true }).click();
    await expect(page.locator(".friend-post")).toHaveCount(2);
    await page.getByRole("button", { name: "Empezados", exact: true }).click();
    await expect(page.locator(".friend-post")).toHaveCount(1);
    await page.getByRole("button", { name: "Todo", exact: true }).click();
    await page.getByRole("button", { name: "Ver más" }).click();
    await expect(page.locator(".friend-post")).toHaveCount(7);
    const edit = page.locator(".friend-post-edit").filter({ hasText: "Astro Bot" });
    await expect(edit).toContainText("Nicomodificó");
    await expect(edit.getByLabel("Datos modificados")).toHaveText("Hs. jugadas 18 hConsola PS5");
    // Long text gets its own line under the field's name.
    await expect(edit.locator(".friend-post-text")).toHaveText("RecordatorioBuscar los bots que faltan en el mundo de las nubes");
    await expect(page.getByText("Primera vez que le gano a Hécate.")).toBeVisible();
    const dropped = page.locator(".friend-post-finished").filter({ hasText: "Metroid Dread" });
    await expect(dropped).toContainText("Nanlo dejó");
    await expect(dropped.getByLabel("Puntuación: 60/100")).toBeVisible();
    await page.getByRole("button", { name: "Terminados", exact: true }).click();
    // Under a filter, a card keeps only the matching parts.
    await expect(page.locator(".friend-post")).toHaveCount(2);
    await expect(page.locator(".friend-post").first()).not.toContainText("modificó");
    await page.getByRole("button", { name: "Todo", exact: true }).click();
    await expect(page.getByRole("button", { name: "Ver más" })).toHaveCount(0);
  });
}

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`a friend's game can be added to Deseos (${name})`, async ({ page }) => {
    const state = await mockApp(page);
    state.records = [
      { ...emptyRecord, id: "20000000-0000-4000-8000-000000000071", gameId: "30000000-0000-4000-8000-000000000071", title: "Hollow Knight Silksong", status: "completed" },
      { ...emptyRecord, id: "20000000-0000-4000-8000-000000000072", gameId: "30000000-0000-4000-8000-000000000072", title: "Clair Obscur: Expedition 33", status: "wishlist" },
    ];
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./?tab=friends");
    const post = (title: string) => page.locator(".friend-post").filter({ hasText: title });
    // Filled for a wish; games in Biblioteca and your own posts have no heart.
    await expect(post("Clair Obscur").getByRole("img", { name: "En tu Lista de deseos" })).toBeVisible();
    await expect(post("Hollow Knight: Silksong").locator(".friend-post-wish")).toHaveCount(0);
    await expect(post("Hades II").locator(".friend-post-wish")).toHaveCount(0);
    await expect(page.locator("button.friend-post-wish")).toHaveCount(1);

    const add = page.getByRole("button", { name: "Agregar Astro Bot a Deseos" });
    await add.click();
    const dialog = page.getByRole("dialog");
    // The title is already searched.
    await expect(dialog.getByLabel("Buscar por título en Steam")).toHaveValue("Astro Bot");
    await expect(dialog.getByRole("button", { name: /^Astro Bot/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await add.click();
    await dialog.getByRole("button", { name: /^Astro Bot/ }).click();
    await dialog.getByRole("button", { name: /^(Agregar|Guardar)/ }).last().click();
    await expect(dialog).toHaveCount(0);
    expect(state.records.at(-1)).toMatchObject({ title: "Astro Bot", status: "wishlist", pages: [storeUrl] });
    await expect(post("Astro Bot").getByRole("img", { name: "En tu Lista de deseos" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Amigos.", level: 1 })).toBeVisible();
    await expect(add).toHaveCount(0);
  });
}

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`a friend's post can get reactions (${name})`, async ({ page }) => {
    const state = await mockApp(page);
    const by = (emoji: string, id: string, who: string) => ({ emoji, by: id, name: who, mine: false });
    state.firstPage = firstPage.map((item) =>
      item.kind === "finished"
        ? { ...item, reactions: [by("🔥", nico, "Nico"), by("😮", sofi, "Sofi")] }
        : item.kind === "started"
          ? { ...item, reactions: [by("👍", nan, "Nan")] }
          : item,
    );
    const writes: string[] = [];
    let fails = false;
    await page.route("**/api/friends/reactions", (route) => {
      const { kind, emoji } = route.request().postDataJSON();
      writes.push([route.request().method(), kind, emoji].join(" "));
      return fails ? route.fulfill({ status: 503, json: { error: { code: "TEMPORARY", message: "No" } } }) : route.fulfill({ json: { ok: true } });
    });
    await page.setViewportSize({ width, height: 844 });
    await page.goto("./?tab=friends");
    const silksong = page.locator(".friend-post", { hasText: "Silksong" });
    const picker = silksong.getByRole("group", { name: "Elegir una reacción" });
    const open = silksong.getByRole("button", { name: "Reaccionar" });

    // Joining someone's reaction, and taking it back.
    await silksong.getByRole("button", { name: "Buenísimo: Nico" }).click();
    const fire = silksong.getByRole("button", { name: "Buenísimo: Nico y vos" });
    await expect(fire).toHaveText("🔥 2");
    await expect(fire).toHaveAttribute("aria-pressed", "true");
    // The card shows them whichever of its posts a filter leaves.
    await page.getByRole("button", { name: "Reseñas", exact: true }).click();
    await expect(fire).toBeVisible();
    await fire.click();
    await expect(silksong.getByRole("button", { name: "Buenísimo: Nico", exact: true })).toHaveText("🔥 1");
    expect(writes).toEqual(["POST finished 🔥", "DELETE finished 🔥"]);

    // Escape closes the picker without choosing.
    await open.click();
    await expect(picker.getByRole("button")).toHaveCount(6);
    const box = (await picker.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual((await silksong.boundingBox())!.x + (await silksong.boundingBox())!.width);
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.click();
    await picker.getByRole("button", { name: "Me entristece" }).click();
    await expect(picker).toHaveCount(0);
    await expect(silksong.getByRole("button", { name: "Me entristece: Vos" })).toBeVisible();

    // One that can't be saved goes away and says so.
    fails = true;
    await open.click();
    await picker.getByRole("button", { name: "Me gusta" }).click();
    await expect(silksong.getByRole("alert")).toContainText("No se pudo guardar tu reacción");
    await expect(silksong.getByRole("button", { name: /^Me gusta/ })).toHaveCount(0);

    // Holding a reaction names who left it, without reacting.
    const count = writes.length;
    await silksong.getByRole("button", { name: "Me sorprende: Sofi" }).click({ delay: 600 });
    await expect(silksong.locator(".post-reaction-names", { hasText: "Sofi" })).toBeVisible();
    expect(writes).toHaveLength(count);

    // Your own post only shows what it got.
    await page.getByRole("button", { name: "Todo", exact: true }).click();
    const mine = page.locator(".friend-post-mine");
    await expect(mine.getByRole("button", { name: "Reaccionar" })).toHaveCount(0);
    await mine.getByRole("button", { name: "Me gusta: Nan" }).click();
    await expect(mine.locator(".post-reaction-names")).toContainText("Nan");
    expect(writes).toHaveLength(count);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("an empty filter says where to look for older posts", async ({ page }) => {
  const state = await mockApp(page);
  state.firstPage = firstPage.filter((item) => item.kind !== "finished" && item.kind !== "session");
  await page.goto("./?tab=friends");
  const finished = page.getByRole("button", { name: "Terminados", exact: true });
  await expect(page.locator(".friend-post").first()).toBeVisible();
  await finished.click();
  await expect(page.getByRole("heading", { name: "No hay juegos terminados" })).toBeVisible();
  await expect(page.getByText("Tocá Ver más para buscar en las anteriores.")).toBeVisible();
  await expect(page.getByText("Todavía no hay novedades")).toHaveCount(0);
  await page.screenshot({ path: join(tmpdir(), "amigos-empty-filter.png"), animations: "disabled" });
  await page.getByRole("button", { name: "Ver más" }).click();
  await expect(page.locator(".friend-post")).toHaveCount(1);

  // With nothing at all, every filter says so.
  state.firstPage = [];
  await page.reload();
  await expect(page.getByRole("heading", { name: "Todavía no hay novedades" })).toBeVisible();
  await finished.click();
  await expect(page.getByRole("heading", { name: "Todavía no hay novedades" })).toBeVisible();
});

for (const [name, width] of [["desktop", 1280], ["phone", 390]] as const) {
  test(`tapping a name in "Tus amigos" shows only that person's posts (${name})`, async ({ page }) => {
    await mockApp(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto("./?tab=friends");
    const side = page.getByRole("complementary", { name: "Tus amigos" });
    const person = (who: string) => side.getByRole("button", { name: new RegExp("^" + who) });
    const posts = page.locator(".friend-post");
    await expect(posts).toHaveCount(4);
    await expect(side.getByRole("button", { name: "Ver todos" })).toHaveCount(0);

    await person("Nico").click();
    await expect(person("Nico")).toHaveAttribute("aria-pressed", "true");
    await expect(posts).toHaveCount(2);
    await expect(posts.filter({ hasText: "Nan" })).toHaveCount(0);
    await page.screenshot({ path: join(tmpdir(), `amigos-persona-${name}.png`), animations: "disabled" });

    // Combined with the type of post, and kept while paging back.
    await page.getByRole("button", { name: "Reseñas", exact: true }).click();
    await expect(posts).toHaveCount(1);
    await expect(posts).toContainText("Astro Bot");
    await page.getByRole("button", { name: "Terminados", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No hay juegos terminados de Nico" })).toBeVisible();
    await page.getByRole("button", { name: "Todo", exact: true }).click();
    await page.getByRole("button", { name: "Ver más" }).click();
    await expect(posts).toHaveCount(3);

    await person("Vos").click();
    await expect(posts).toHaveCount(1);
    await expect(posts).toContainText("(vos)");
    // The same name again, or "Ver todos", brings everyone back.
    await person("Vos").click();
    await expect(posts).toHaveCount(7);
    await person("Nan").click();
    await expect(posts).toHaveCount(3);
    await side.getByRole("button", { name: "Ver todos" }).click();
    await expect(posts).toHaveCount(7);
  });
}

test("Amigos fits a phone screen with many friends and long names", async ({ page }) => {
  const state = await mockApp(page);
  state.friends.push(
    { id: sofi, name: "mateoisrailev+gamejournal-test", show_reviews: true, show_sessions: true, show_details: true },
    { id: "10000000-0000-4000-8000-000000000005", name: "Roger", show_reviews: true, show_sessions: true, show_details: true },
  );
  state.others = [];
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("./?tab=friends");
  await expect(page.getByRole("heading", { name: "Tus amigos · 4" })).toBeVisible();
  await expect(page.locator(".friend-post").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const feed = await page.locator(".friends-feed").boundingBox();
  expect(feed!.x + feed!.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: join(tmpdir(), "amigos-phone-many.png"), fullPage: true, animations: "disabled" });
});

test("Configuración lets you rename people, choose what each friend sees and remove or add friends", async ({ page }) => {
  const state = await mockApp(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("./?tab=friends");
  await page.getByRole("button", { name: "Elegir qué ve cada amigo" }).click();
  const panel = page.locator(".friends-settings");
  await expect(panel).toBeInViewport();

  await panel.getByLabel("Tu nombre").fill("Mateo I.");
  await panel.getByRole("button", { name: "Guardar" }).first().click();
  await expect.poll(() => state.writes.at(-1)).toEqual({ method: "PATCH", path: "/api/account", body: { name: "Mateo I." } });

  const friends = panel.getByRole("list", { name: "Tus amigos" });
  const nicoRow = friends.getByRole("listitem").filter({ hasText: "Nico" });
  await nicoRow.getByRole("checkbox", { name: "Por qué y comentarios" }).uncheck();
  await expect.poll(() => state.writes.at(-1)).toEqual({
    method: "PATCH",
    path: "/api/friends",
    body: { friendId: nico, show_details: false },
  });
  await nicoRow.getByRole("checkbox", { name: "Reseñas" }).uncheck();
  await expect(nicoRow.getByRole("checkbox", { name: "Por qué y comentarios" })).toBeDisabled();
  await page.screenshot({ path: join(tmpdir(), "amigos-configuracion.png"), fullPage: true, animations: "disabled" });

  await nicoRow.getByRole("button", { name: "Cambiar nombre" }).click();
  await nicoRow.getByLabel("Nombre de Nico").fill("Nicolás");
  await nicoRow.getByRole("button", { name: "Guardar" }).click();
  await expect(friends).toContainText("Nicolás");
  expect(state.writes.at(-1)).toEqual({ method: "PATCH", path: "/api/account", body: { memberId: nico, name: "Nicolás" } });

  await friends.getByRole("listitem").filter({ hasText: "Nan" }).getByRole("button", { name: "Quitar amigo" }).click();
  const others = panel.getByRole("list", { name: "Otras personas" });
  await expect(others).toContainText("Nan");
  await expect(friends.getByRole("listitem")).toHaveCount(1);
  await others.getByRole("listitem").filter({ hasText: "Sofi" }).getByRole("button", { name: "Agregar amigo" }).click();
  await expect(friends).toContainText("Sofi");
  expect(state.writes.filter((write) => write.method === "DELETE" || write.method === "POST")).toEqual([
    { method: "DELETE", path: "/api/friends", body: { friendId: nan } },
    { method: "POST", path: "/api/friends", body: { friendId: sofi } },
  ]);
});
