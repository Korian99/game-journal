import { expect, it } from "vitest";
import { refreshNotice } from "@/features/stores/refresh-notice";

it("reports the check, and any store that is paused", () => {
  expect(refreshNotice({ pausedStores: [] })).toBe("Precios consultados.");
  expect(refreshNotice({ ok: true })).toBe("Precios consultados.");
  expect(refreshNotice({ pausedStores: ["steam"] })).toMatch(/^Steam no acepta más/);
  expect(refreshNotice({ pausedStores: ["nintendo", "steam"] })).toMatch(
    /^Nintendo y Steam no aceptan más/,
  );
});
