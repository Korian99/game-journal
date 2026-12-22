// Decides which slow test suites a pull request needs, from the files it touches.
// Lint, types, unit tests, the build and the login tests always run, so they are
// not listed here.
//
// The "Pick checks" job of .github/workflows/ci.yml runs this file before
// anything is installed: it can only import what comes with Node.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const browser = ["browser"];
const database = ["database"];
const both = ["browser", "database"];
const neither = [];

// The first rule that matches a file wins. A path that ends in "/" is a folder.
// tests/unit/repository/pick-checks.test.ts fails when a file has no rule, or
// when a suite uses a file whose rule skips that suite.
export const rules = [
  // The database tests save and restore a backup, and backups read these files.
  { path: "src/features/backups/export.ts", runs: both },
  { path: "src/features/notebook/notebook.ts", runs: both },
  { path: "src/features/settings/appearance-contracts.ts", runs: both },
  { path: "src/features/settings/data-checks.ts", runs: both },
  { path: "src/features/settings/journal-palette.ts", runs: both },
  { path: "src/features/settings/scoring-guide.ts", runs: both },
  { path: "src/lib/api-errors.ts", runs: both },
  { path: "src/lib/contracts.ts", runs: both },
  { path: "src/lib/covers.ts", runs: both },
  { path: "src/lib/dates.ts", runs: both },
  { path: "src/lib/journal/console-labels.ts", runs: both },
  { path: "src/lib/journal/status-schema.ts", runs: both },
  { path: "src/lib/releases.ts", runs: both },
  { path: "src/lib/types.ts", runs: both },
  { path: "src/features/backups/drive-status.ts", runs: browser }, // shown in Configuración
  { path: "src/features/backups/snapshot-status.ts", runs: browser }, // shown in Configuración
  { path: "src/features/backups/", runs: database },

  // The browser tests use the real screens with made-up API answers.
  { path: "src/app/api/", runs: neither },
  { path: "src/app/", runs: browser },
  { path: "src/components/", runs: browser },
  { path: "src/features/", runs: browser },
  { path: "src/hooks/", runs: browser },
  { path: "src/lib/", runs: browser },
  { path: "src/instrumentation.ts", runs: browser },
  { path: "src/proxy.ts", runs: browser },
  { path: "public/", runs: browser },

  { path: "supabase/functions/", runs: neither },
  { path: "supabase/", runs: database },

  { path: "e2e/mocked/", runs: browser },
  { path: "e2e/", runs: neither },
  { path: "tests/browser-fixture/", runs: browser },
  { path: "tests/database/", runs: database },
  { path: "tests/fixtures/", runs: database },
  { path: "tests/support/", runs: database },
  { path: "tests/unit/", runs: neither },

  { path: "docs/", runs: neither },
  { path: "odd/", runs: neither },
  { path: ".engram/", runs: neither },
  { path: ".env.example", runs: neither },
  { path: ".gitignore", runs: neither },
  { path: ".vercelignore", runs: neither },
  { path: "AGENTS.md", runs: neither },
  { path: "README.md", runs: neither },
  { path: "TODO.MD", runs: neither },

  // Packages, workflows and settings can change how any suite runs.
  { path: ".github/", runs: both },
  { path: "scripts/", runs: both },
  { path: "eslint.config.mjs", runs: both },
  { path: "next-env.d.ts", runs: both },
  { path: "next.config.ts", runs: both },
  { path: "package-lock.json", runs: both },
  { path: "package.json", runs: both },
  { path: "playwright.config.ts", runs: both },
  { path: "playwright.mock.config.ts", runs: both },
  { path: "postcss.config.mjs", runs: both },
  { path: "tsconfig.json", runs: both },
  { path: "vitest.config.ts", runs: both },
];

export function ruleFor(file) {
  return rules.find(({ path }) =>
    path.endsWith("/") ? file.startsWith(path) : file === path,
  );
}

/**
 * For each suite, the files that need it. A file without a rule needs both.
 * @param {string[]} files
 */
export function pickChecks(files) {
  // A pull request always changes something, so an empty list is a mistake.
  if (!files.length) throw Error("No changed files were found.");
  const needing = (suite) =>
    files.filter((file) => (ruleFor(file)?.runs ?? both).includes(suite));
  return { browser: needing("browser"), database: needing("database") };
}

// On a pull request, GitHub checks out the result of merging it: the first
// parent is main, so comparing with it gives exactly what would change there.
// --no-renames lists a moved file under its old and its new path.
function changedFiles() {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  git("rev-parse", "--verify", "HEAD^2"); // Fails if this isn't a merge.
  return git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD")
    .split("\0")
    .filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const names = { browser: "Browser tests", database: "Database tests" };
  const lines = [];
  for (const [suite, files] of Object.entries(pickChecks(changedFiles()))) {
    const others = files.length > 1 ? ` and ${files.length - 1} more` : "";
    lines.push(
      files.length
        ? `- ${names[suite]}: run, because of \`${files[0]}\`${others}`
        : `- ${names[suite]}: skipped, no changed file needs them`,
    );
    if (process.env.GITHUB_OUTPUT)
      fs.appendFileSync(process.env.GITHUB_OUTPUT, `${suite}=${files.length > 0}\n`);
  }
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}
