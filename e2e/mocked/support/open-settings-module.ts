import { expect, type Page } from "@playwright/test";

/** Opens a module of Configuración, which starts minimized. A reload keeps it open. */
export async function openSettingsModule(page: Page, title: string) {
  const toggle = page
    .getByRole("heading", { name: title, exact: true, level: 2 })
    .getByRole("button", { name: title, exact: true });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}
