import { test, expect } from "@playwright/test";
import { emptyRecord } from "@/lib/types";
import { openFullGame } from "../support/open-full-game";

test("Nueva partida starts today in Argentina, also after nine at night", async ({
  page,
}) => {
  // Half past ten at night on December 31 in Argentina: already 2027 in UTC.
  await page.clock.setFixedTime(new Date("2027-01-01T01:30:00Z"));
  const game = {
    ...emptyRecord,
    id: "20000000-0000-4000-8000-000000000001",
    gameId: "30000000-0000-4000-8000-000000000001",
    title: "Portal",
    status: "completed",
    started: "01/02/2026",
    finished: "03/02/2026",
    period: "2026",
    updated_at: "2026-02-03T10:00:00Z",
  };
  const saved: (typeof game)[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/records" && route.request().method() === "POST") {
      const record = {
        ...route.request().postDataJSON(),
        id: "20000000-0000-4000-8000-000000000002",
        updated_at: "2027-01-01T01:30:00Z",
      };
      saved.push(record);
      return route.fulfill({
        json: { id: record.id, gameId: game.gameId, record },
      });
    }
    return route.fulfill({
      json:
        url.pathname === "/api/records"
          ? { records: [game], member: { display_name: "Fixture", role: "member" } }
          : url.pathname === "/api/notifications"
            ? {
                items: [],
                unreadCount: 0,
                nextCursor: null,
                checkedAt: new Date().toISOString(),
              }
            : url.pathname === "/api/backups"
              ? { checkedAt: new Date().toISOString(), latest: null, lastSuccess: null }
              : [],
    });
  });
  await page.goto("./?tab=library");
  await openFullGame(page, game.title);
  await page.getByRole("tab", { name: "Más", exact: true }).click();
  await page.getByRole("button", { name: "Nueva partida", exact: true }).click();

  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({
    title: "Portal",
    status: "playing",
    started: "31/12/2026",
    finished: "",
    period: "2026",
  });
});
