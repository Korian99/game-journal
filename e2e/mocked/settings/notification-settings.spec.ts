import { expect, test } from "@playwright/test";
import { openSettingsModule } from "../support/open-settings-module";

const label = "No notificar descuentos de juegos ya comprados";

test("sale alerts for bought games are skipped until the switch is turned off", async ({ page }) => {
  let preferences: Record<string, boolean> = {
    discounts: true,
    targets: true,
    skip_owned_discounts: true,
    releases: true,
    release_dates: true,
  };
  const saved: unknown[] = [];
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/records")
      return route.fulfill({
        json: {
          records: [],
          member: { id: "10000000-0000-4000-8000-000000000001", role: "member", display_name: "Fixture" },
        },
      });
    if (path === "/api/sharing") return route.fulfill({ json: { shared: [], members: [], grants: [] } });
    if (path === "/api/notification-settings") {
      if (route.request().method() === "PUT") {
        preferences = route.request().postDataJSON();
        saved.push(preferences);
      }
      return route.fulfill({ json: preferences });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("./?tab=settings");
  await openSettingsModule(page, "Avisos y alertas");
  const option = page.getByRole("checkbox", { name: label });
  await expect(option).toBeChecked();
  await option.click();
  await expect(option).not.toBeChecked();
  await expect.poll(() => saved).toEqual([
    { discounts: true, targets: true, skip_owned_discounts: false, releases: true, release_dates: true },
  ]);

  await page.reload();
  await expect(page.getByRole("checkbox", { name: label })).not.toBeChecked();
});
