import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { expect, it } from "vitest";
import { pickChecks, ruleFor, rules } from "../../../scripts/pick-checks.mjs";
import { importedFiles } from "./imported-files";

const ruleFile = "scripts/pick-checks.mjs";
const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter((file) => file && fs.existsSync(file));
const inFolder = (folder: string) => files.filter((file) => file.startsWith(folder));
const runs = (...changed: string[]) => {
  const needing = pickChecks(changed);
  return (["browser", "database"] as const).filter((suite) => needing[suite].length);
};

it.each([
  ["src/features/friends/friends-view.tsx", ["browser"]],
  ["src/app/globals.css", ["browser"]],
  ["src/lib/resource.ts", ["browser"]],
  ["src/lib/backups/bundle.ts", ["database"]],
  ["src/lib/types.ts", ["browser", "database"]],
  ["supabase/migrations/20270101000000_example.sql", ["database"]],
  ["tests/database/friends.integration.sql", ["database"]],
  ["e2e/mocked/friends/friends.spec.ts", ["browser"]],
  ["e2e/app.spec.ts", []],
  ["src/app/api/friends/route.ts", []],
  ["supabase/functions/price-worker/index.ts", []],
  ["tests/unit/friends/friends-api.test.ts", []],
  ["docs/setup.md", []],
  ["package-lock.json", ["browser", "database"]],
  [".github/workflows/ci.yml", ["browser", "database"]],
  ["a-new-folder/file.ts", ["browser", "database"]],
])("picks the suites for a change in %s", (file, suites) => {
  expect(runs(file)).toEqual(suites);
});

it("adds up the suites of every changed file and names the files that need them", () => {
  const changed = [
    "docs/setup.md",
    "supabase/migrations/20270101000000_example.sql",
    "src/features/friends/friends-view.tsx",
  ];
  expect(pickChecks(changed)).toEqual({ database: [changed[1]], browser: [changed[2]] });
});

it("refuses to skip suites when the list of changes is empty", () => {
  expect(() => pickChecks([])).toThrow("No changed files");
});

it("has a rule for every file", () => {
  expect(
    files.filter((file) => !ruleFor(file)),
    `Add the folder to ${ruleFile} and choose which suites it needs.`,
  ).toEqual([]);
});

it("has no rule for files that are gone", () => {
  expect(
    rules.map(({ path }) => path).filter((path) => !files.some((file) => ruleFor(file)?.path === path)),
    `Remove these paths from ${ruleFile}.`,
  ).toEqual([]);
});

it("runs the database tests when a file they use changes", () => {
  const used = [
    ...importedFiles(["scripts/test-database.ts"]),
    ...inFolder("supabase/migrations/"),
    ...inFolder("tests/database/"),
  ];
  expect(used).toContain("src/lib/backups/restore.ts");
  expect(
    used.filter((file) => !ruleFor(file)?.runs.includes("database")),
    `The database tests use these files, so their rule in ${ruleFile} must include the database suite.`,
  ).toEqual([]);
}, 20000);

it("runs the browser tests when a file they use changes", () => {
  const used = importedFiles([
    "tests/browser-fixture/main.tsx",
    "tests/browser-fixture/client.ts",
    ...inFolder("e2e/mocked/"),
  ]);
  expect(used).toContain("src/features/journal/journal-app.tsx");
  expect(used).toContain("src/features/friends/friends.css");
  expect(
    used.filter((file) => !ruleFor(file)?.runs.includes("browser")),
    `The browser tests use these files, so their rule in ${ruleFile} must include the browser suite.`,
  ).toEqual([]);
}, 20000);

it("keeps tests in folders named after what they test", () => {
  const areas = new Set([
    ...fs.readdirSync("src/features"),
    "backups", // src/lib/backups and the manual export
    "repository", // this file
    "shared", // src/lib code that every area uses
    "support", // helpers for the browser tests
  ]);
  const area = (file: string, folder: string) => {
    const [name, ...rest] = file.slice(folder.length).split("/");
    return rest.length ? name : undefined;
  };
  expect(
    ["tests/unit/", "e2e/mocked/"].flatMap((folder) =>
      inFolder(folder).filter((file) => !areas.has(area(file, folder) ?? "")),
    ),
    "Move these files to a folder named after a src/features folder.",
  ).toEqual([]);
});
