import fs from "node:fs";
import { disposableDatabase } from "../tests/support/disposable-db.mjs";
import { backupFixture, backupOwner, gameId, runId } from "../tests/fixtures/backup";
import {
  parseBackupSnapshot,
  verifyBackupBundle,
  sha256,
  type BackupSnapshot,
} from "../src/features/backups/bundle";
import { palettePresets } from "../src/features/settings/journal-palette";
import { restoreSql } from "../src/features/backups/restore";
import { runBackupJob, type BackupJob } from "../src/features/backups/worker";
// No connection-string option is supported: these tests always create isolated, owned Docker containers.
await disposableDatabase(async (sql: (input: string) => string) => {
  for (const name of fs
    .readdirSync("tests/database")
    .filter(
      (name) =>
        name.endsWith(".integration.sql") ||
        name === "explicit-grants.verify.sql",
    )
    .sort()) {
    const result = sql(fs.readFileSync("tests/database/" + name, "utf8"));
    if (name.endsWith(".verify.sql") && !result.includes("PASS"))
      throw Error(result);
    console.log("PASS SQL " + name);
  }
  // Old copies must stay restorable. This one is version 4, from before series,
  // appearance, play sessions and Cuaderno. The files above leave no data behind.
  const oldOwner = "88888888-8888-4888-8888-888888888888";
  const old = parseBackupSnapshot(JSON.stringify(backupFixture()));
  sql(
    "insert into auth.users(id,email) values('" +
      oldOwner +
      "','old-recovery@example.invalid');insert into public.members(id,display_name) values('" +
      oldOwner +
      "','Old recovery');",
  );
  sql(restoreSql(old, oldOwner).sql);
  const restored = sql(
    "select g.data->>'title'||':'||(p.data->>'status')||':'||(p.data->>'notes') from public.playthroughs p join public.games g on g.id=p.game_id and g.owner_id=p.owner_id where p.owner_id='" +
      oldOwner +
      "';",
  );
  if (restored.trim() !== "Recovery fixture:completed:PRIVATE REVIEW")
    throw Error("Recovery of an old backup lost data");
  console.log("PASS restore of a version 4 backup");
});
await disposableDatabase(async (sql: (input: string) => string) => {
  const snapshotData: BackupSnapshot = parseBackupSnapshot(
    JSON.stringify(backupFixture()),
  );
  snapshotData.version = 10;
  const notes = "Hades II\nIt's out; \\ 'quoted'";
  snapshotData.sourceTables.notebook = { owner_id: backupOwner, content: notes };
  snapshotData.sourceTables.play_sessions = [
    {
      id: "57575757-5757-4757-8757-575757575757",
      owner_id: backupOwner,
      entry_id: snapshotData.records[0].id!,
      played_on: "2026-12-16",
      note: "RECOVERED SESSION",
      hours: 2.5,
      created_at: "2026-12-16T22:00:00Z",
      updated_at: "2026-12-16T22:00:00Z",
    },
  ];
  snapshotData.sourceTables.member_appearance = {
    member_id: backupOwner,
    mode: "light",
    palette: palettePresets[1].palette,
    playthrough_id: snapshotData.sourceTables.playthroughs[0].id,
    accent: "#aabbcc",
  };
  snapshotData.sourceTables.data_check_preferences = [
    { owner_id: backupOwner, review: true, console: false, hours: true },
  ];
  snapshotData.sourceTables.data_check_dismissals = [
    {
      owner_id: backupOwner,
      entry_id: snapshotData.records[0].id!,
      kind: "missing-review",
      field_values: ["completed", null],
    },
  ];
  snapshotData.sourceTables.scoring_guide = [
    {
      owner_id: backupOwner,
      score_threshold: 95,
      meaning: "RECOVERED PERSONAL SCALE",
    },
  ];
  const cover = {
    provider: "steam" as const,
    providerUrl:
      "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/header.jpg",
    overrideUrl: "https://assets.nintendo.com/image/upload/manual.jpg",
  };
  Object.assign(snapshotData.sourceTables.games[0].data, { cover });
  const nextGameId = "23232323-2323-4323-8323-232323232324",
    seriesId = "56565656-5656-4656-8656-565656565657";
  snapshotData.sourceTables.games.push({
    ...snapshotData.sourceTables.games[0],
    id: nextGameId,
    data: { title: "RECOVERED SEQUEL" },
  });
  snapshotData.sourceTables.game_series = [
    {
      id: seriesId,
      owner_id: backupOwner,
      name: "RECOVERED SERIES",
      updated_at: "2026-10-21T06:00:00Z",
    },
  ];
  snapshotData.sourceTables.game_series_members = [
    { owner_id: backupOwner, series_id: seriesId, game_id: gameId, position: 0 },
    { owner_id: backupOwner, series_id: seriesId, game_id: nextGameId, position: 2 },
  ];
  const deletedId = "56565656-1111-4111-8111-111111111111",
    deletedAt = "2026-10-21T06:00:00Z";
  snapshotData.trash.push({
    ...snapshotData.records[0],
    id: deletedId,
    review_details: "PRIVATE TRASH",
    deleted_at: deletedAt,
  });
  snapshotData.sourceTables.playthroughs.push({
    ...snapshotData.sourceTables.playthroughs[0],
    id: deletedId,
    data: { status: "completed", notes: "PRIVATE TRASH" },
    deleted_at: deletedAt,
  });
  const targetOwner = "78787878-7878-4878-8878-787878787878",
    text = JSON.stringify(snapshotData),
    files = new Map<string, Uint8Array>();
  const job: BackupJob = {
    runId: "56565656-5656-4656-8656-565656565656",
    ownerId: backupOwner,
    sourceRunId: runId,
    sourceSha256: sha256(text),
    payloadText: text,
    leaseToken: "67676767-6767-4676-8676-676767676767",
    folderId: "fixture_folder",
    refreshToken: "fixture_refresh",
    fileIds: {},
    manifest: null,
  };
  const result = await runBackupJob({
    claim: async () => job,
    checkpoint: async (_job, ids, manifest) => {
      job.fileIds = ids;
      job.manifest = manifest;
    },
    finish: async () => {},
    retention: async () => [],
    pruned: async () => {},
    client: () => ({
      reserveIds: async () => ({
        json: "json",
        excel: "excel",
        manifest: "manifest",
      }),
      uploadAndVerify: async (id, artifact) => {
        files.set(id, artifact.bytes);
      },
      deleteVerified: async () => {},
    }),
  });
  if (result.status !== "succeeded")
    throw Error("Mocked external upload failed");
  const snapshot = verifyBackupBundle(
    files.get("json")!,
    files.get("excel")!,
    files.get("manifest")!,
  );
  const recovery = restoreSql(snapshot, targetOwner);
  sql(
    "insert into auth.users(id,email) values('" +
      targetOwner +
      "','recovery@example.invalid');insert into public.members(id,display_name) values('" +
      targetOwner +
      "','Disposable recovery');insert into public.member_appearance(member_id) values('" +
      targetOwner +
      "');",
  );
  sql(recovery.sql);
  const check = sql(
    "select data->>'notes' from public.playthroughs where owner_id='" +
      targetOwner +
      "';",
  );
  if (!check.includes("PRIVATE REVIEW") || !check.includes("PRIVATE TRASH"))
    throw Error("Recovery lost review text");
  const removed = sql(
    "select count(*) from public.playthroughs where deleted_at is not null;",
  );
  if (removed.trim() !== "1") throw Error("Recovery lost trash metadata");
  const restoredGuide = sql(
    "select meaning from public.scoring_guide where owner_id='" +
      targetOwner +
      "' and score_threshold=95;",
  );
  if (restoredGuide.trim() !== "RECOVERED PERSONAL SCALE")
    throw Error("Recovery lost personal scoring guide");
  const checkState = sql(
    "select p.review::text||':'||p.hours::text||':'||d.kind from public.data_check_preferences p join public.data_check_dismissals d using(owner_id) where p.owner_id='" +
      targetOwner +
      "';",
  );
  if (!checkState.includes("true:true:missing-review"))
    throw Error("Recovery lost owner-mapped data-check state");
  const appearance = sql(
    "select mode||':'||(palette #>> '{dark,bg}')||':'||playthrough_id::text||':'||accent from public.member_appearance where member_id='" +
      targetOwner +
      "';",
  );
  const pinId = snapshotData.sourceTables.playthroughs[0].id;
  if (appearance.trim() !== `light:${palettePresets[1].palette.dark.bg}:${pinId}:#aabbcc`)
    throw Error("Recovery lost owner-mapped appearance state");
  const session = sql(
    "select note||':'||hours::text||':'||played_on::text from public.play_sessions where owner_id='" +
      targetOwner +
      "';",
  );
  if (session.trim() !== "RECOVERED SESSION:2.50:2026-12-16")
    throw Error("Recovery lost owner-mapped play sessions");
  const notebook = sql(
    "select content from public.notebooks where owner_id='" + targetOwner + "';",
  );
  if (notebook !== notes + "\n") throw Error("Recovery lost the notebook");
  const restoredCover = sql(
    "select data->'cover' from public.games where data ? 'cover' and owner_id='" +
      targetOwner +
      "';",
  );
  const { providerUrl, overrideUrl } = JSON.parse(restoredCover);
  if (providerUrl !== cover.providerUrl || overrideUrl !== cover.overrideUrl)
    throw Error("Recovery lost the game's covers");
  const series = sql(
    "select s.name||':'||string_agg((g.data->>'title')||'@'||m.position,',' order by m.position) from public.game_series s join public.game_series_members m on m.series_id=s.id and m.owner_id=s.owner_id join public.games g on g.id=m.game_id and g.owner_id=m.owner_id where s.owner_id='" +
      targetOwner +
      "' group by s.name;",
  );
  if (series.trim() !== "RECOVERED SERIES:Recovery fixture@0,RECOVERED SEQUEL@2")
    throw Error("Recovery lost the series or the order of its games");
  const privacy = sql("select count(*) from public.shared_entries;");
  if (privacy.trim() !== "0")
    throw Error("Recovery unexpectedly restored sharing");
  console.log(
    "PASS JSON + Excel + manifest upload and restore into an empty disposable database with explicit owner mapping",
  );
});
