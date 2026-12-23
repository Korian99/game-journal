import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" })
  .split("\n")
  .filter((file) => file && fs.existsSync(file));
const read = (file: string) => fs.readFileSync(file, "utf8");

it("has no styles for classes that nothing uses", () => {
  const code = files
    .filter((file) => /^src\/.*\.tsx?$/.test(file))
    .map(read)
    .join("\n");
  const words = new Set(code.match(/[\w-]+/g));
  // Some names are made in the code, such as "inline-" + field.
  const prefixes = [...code.matchAll(/([a-z][\w-]+-)(?:"|\$\{)/g)].map((match) => match[1]);
  const unused = files
    .filter((file) => /^src\/.*\.css$/.test(file))
    .flatMap((file) => {
      const selectors = read(file)
        .replace(/\/\*.*?\*\//gs, "")
        .replace(/\{[^{}]*\}/g, "{}");
      const names = new Set([...selectors.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((match) => match[1]));
      return [...names]
        .filter((name) => !words.has(name) && !prefixes.some((prefix) => name.startsWith(prefix)))
        .map((name) => `${file}: .${name}`);
    });
  expect(unused, "Remove these styles.").toEqual([]);
});

it("has no documentation about files that are gone", () => {
  const missing = files
    .filter((file) => /^(docs\/)?[^/]+\.md$/.test(file)) // docs/archive describes the past
    .flatMap((file) => {
      const text = read(file);
      const paths = [
        ...text.matchAll(/(?<![\w./-])(?:src|docs|scripts|supabase|tests|e2e|public|\.github)\/[\w./()-]*/g),
      ].map(([found]) => found.replace(/[.)(]+$/, ""));
      const links = [...text.matchAll(/\]\(([^)#:]+)(?:#[^)]*)?\)/g)].map((match) =>
        path.join(path.dirname(file), match[1]),
      );
      return [...paths, ...links]
        .filter((found) => !fs.existsSync(found))
        .map((found) => `${file}: ${found}`);
    });
  expect(missing, "Correct these paths.").toEqual([]);
});
