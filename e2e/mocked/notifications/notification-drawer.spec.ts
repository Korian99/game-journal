import { test, expect } from "@playwright/test";
test("notification drawer has exact unread counts, pagination and targeted read actions", async ({
  page,
}) => {
  let readId: string | undefined;
  const item = {
    id: "10000000-0000-4000-8000-000000000001",
    title: "Discount fixture",
    body: "New price",
    read_at: null,
    kind: "discount",
    url: "/?tab=wishlist",
    created_at: "2026-10-21T10:00:00Z",
  };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/records")
      return route.fulfill({
        json: {
          records: [],
          member: { display_name: "Fixture", role: "member" },
        },
      });
    if (url.pathname === "/api/notifications") {
      if (route.request().method() === "PATCH") {
        readId = route.request().postDataJSON().ids?.[0];
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({
        json: {
          items: url.searchParams.has("cursor")
            ? [
                {
                  ...item,
                  id: "10000000-0000-4000-8000-000000000002",
                  title: "Older fixture",
                },
              ]
            : readId
              ? []
              : [item],
          unreadCount: readId ? 344 : 345,
          nextCursor: url.searchParams.has("cursor") ? null : "cursor",
          checkedAt: new Date().toISOString(),
        },
      });
    }
    return route.fulfill({
      json:
        url.pathname === "/api/sharing"
          ? { shared: [], members: [], grants: [] }
          : url.pathname === "/api/backups"
            ? {
                checkedAt: new Date().toISOString(),
                lastSuccess: null,
                latest: null,
              }
            : [],
    });
  });
  await page.goto("./");
  await expect(
    page.getByRole("button", { name: "Ver notificaciones" }),
  ).toHaveText("345");
  await page.getByRole("button", { name: "Ver notificaciones" }).click();
  const drawer = page.getByRole("dialog", { name: "Notificaciones" });
  await drawer.getByRole("button", { name: "Cargar más" }).click();
  await expect(
    drawer.getByText("Older fixture", { exact: true }),
  ).toBeVisible();
  await drawer
    .getByRole("button", { name: "Marcar como leída", exact: true })
    .first()
    .click();
  await expect.poll(() => readId).toBe(item.id);
  await expect(
    page.getByRole("button", {
      name: "Ver notificaciones",
      includeHidden: true,
    }),
  ).toHaveText("344");
  await drawer.getByLabel("Mostrar").selectOption("all");
  await expect(page).toHaveURL(/notificationRead=all/);
  await page.screenshot({
    path: "test-results/notifications-desktop.png",
    fullPage: true,
  });
});
