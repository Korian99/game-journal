import fs from "node:fs";
// Deno needs the extension in every import, and each function has its own folder.
const copy = (source) =>
  fs
    .readFileSync(source, "utf8")
    .replace(/from "(?:\.\/|\.\.\/\.\.\/lib\/)(dates|releases|types)"/g, 'from "./$1.ts"');
const copies = [
  ["notification-worker/dates.ts", "src/lib/dates.ts"],
  ["notification-worker/notification-release.ts", "src/lib/notification-release.ts"],
  ["notification-worker/push-endpoint.ts", "src/features/notifications/push-endpoint.ts"],
  ["notification-worker/releases.ts", "src/lib/releases.ts"],
  ["notification-worker/types.ts", "src/lib/types.ts"],
  ["price-worker/console-labels.ts", "src/lib/journal/console-labels.ts"],
  ["price-worker/dates.ts", "src/lib/dates.ts"],
  ["price-worker/domain.ts", "src/features/stores/price-parser.ts"],
  ["price-worker/types.ts", "src/lib/types.ts"],
].map(([file, source]) => ["supabase/functions/" + file, copy(source)]);
if (process.argv.includes("--check")) {
  for (const [file, content] of copies)
    if (
      fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n") !==
      content.replaceAll("\r\n", "\n")
    )
      throw Error(
        "Worker copy is outdated: " +
          file +
          ". Run node scripts/sync-worker-domain.mjs",
      );
  console.log("Worker domain matches the application.");
} else {
  for (const [file, content] of copies) fs.writeFileSync(file, content);
  console.log("Worker domain synchronized.");
}
