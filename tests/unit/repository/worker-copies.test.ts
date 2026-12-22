import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("keeps the Edge Functions' copies of the app's rules up to date", () => {
  expect(
    execFileSync("node", ["scripts/sync-worker-domain.mjs", "--check"], { encoding: "utf8" }),
  ).toContain("matches the application");
});
