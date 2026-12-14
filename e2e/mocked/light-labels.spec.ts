import { expect, test, type Locator } from "@playwright/test";
import { emptyRecord } from "../../src/lib/types";

const gameId = "30000000-0000-4000-8000-000000000001";
const records = [
  { ...emptyRecord, id: "20000000-0000-4000-8000-000000000001", title: "Terminado", status: "completed", finished: "2026-10-16" },
  { ...emptyRecord, id: "20000000-0000-4000-8000-000000000002", gameId, title: "En oferta", status: "wishlist" },
  { ...emptyRecord, id: "20000000-0000-4000-8000-000000000003", title: "Lanzado", status: "upcoming", release: "2020-01-01" },
];
const offers = [
  {
    id: "40000000-0000-4000-8000-000000000001", game_id: gameId, url: "https://store.steampowered.com/app/620/",
    store: "steam", region: "AR", currency: "USD", price: 14.99, regular_price: 29.99, discount: 50, status: "available",
    checked_at: "2026-12-14T10:00:00Z", last_success_at: "2026-12-14T10:00:00Z", error: null, watched: true, target_price: null,
  },
];

/** WCAG contrast between the text and every background painted behind it. */
const contrast = (label: Locator) =>
  label.evaluate((element) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const backgrounds: string[] = [];
    for (let node: Element | null = element; node; node = node.parentElement)
      backgrounds.unshift(getComputedStyle(node).backgroundColor);
    const read = () => {
      const [red, green, blue] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    for (const color of backgrounds) {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    }
    const background = read();
    canvas.fillStyle = getComputedStyle(element).color;
    canvas.fillRect(0, 0, 1, 1);
    const text = read();
    return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
  });

for (const [tab, selector] of [
  ["library", ".status.completed"],
  ["wishlist", ".discount"],
  ["upcoming", ".released-badge"],
] as const)
  for (const width of [390, 1280])
    test(`${selector} is readable in the light theme at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/api/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        return route.fulfill({
          json:
            path === "/api/records"
              ? { records, member: { role: "member", display_name: "Fixture" } }
              : path === "/api/offers"
                ? offers
                : [],
        });
      });
      await page.goto(`./?tab=${tab}&year=all`);
      const label = page.locator(selector).filter({ visible: true }).first();
      await expect(label).toBeVisible();
      await page.evaluate(() => document.documentElement.classList.add("light"));
      // Highlighted and hovered rows are the darkest background.
      await label.hover();
      await page.waitForTimeout(300);
      expect(await contrast(label)).toBeGreaterThanOrEqual(4.5);
    });
