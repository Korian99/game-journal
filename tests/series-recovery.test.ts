import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { backupFixture, gameId, recordId, runId } from "./fixtures/backup";
import { getSeriesProgress } from "../src/features/library/series/series";
import {
  buildBackupBundle,
  parseBackupSnapshot,
  verifyBackupBundle,
  type BackupSnapshot,
} from "../src/lib/backups/bundle";
import { restoreSql } from "../src/lib/backups/restore";
import { emptyRecord, toRecordStorage } from "../src/lib/types";

const targetOwner = "78787878-7878-4878-8878-787878787878";
const seriesId = "56565656-5656-4656-8656-565656565656";
const emptySeriesId = "56565656-5656-4656-8656-565656565657";
const secondGame = "23232323-2323-4323-8323-232323232324";
const thirdGame = "23232323-2323-4323-8323-232323232325";
const replayId = "34343434-3434-4434-8434-343434343435";
const trashedId = "34343434-3434-4434-8434-343434343436";
const stamp = "2026-12-01T06:00:00Z";

// A version 8 snapshot (the format the current capture function emits) with
// one ordered series whose positions have a gap, a replay, a trashed last
// completion, and a member game without artwork, plus an empty series.
function seriesSnapshot() {
  const base = backupFixture();
  const entry = (
    id: string,
    game: string,
    title: string,
    status: typeof emptyRecord.status,
  ) => ({
    ...toRecordStorage(emptyRecord),
    id,
    gameId: game,
    title,
    status,
    updated_at: stamp,
  });
  const replay = entry(replayId, gameId, "Recovery fixture", "playing");
  const trashed = {
    ...entry(trashedId, secondGame, "Continuación", "completed"),
    deleted_at: stamp,
  };
  const pending = entry(
    "34343434-3434-4434-8434-343434343437",
    thirdGame,
    "Precuela",
    "wishlist",
  );
  const play = (
    record: { id: string; gameId: string; status: string },
    deleted_at: string | null = null,
  ) => ({
    id: record.id,
    game_id: record.gameId,
    owner_id: base.ownerId,
    data: { status: record.status },
    source_key: null,
    source_snapshot: {},
    updated_at: stamp,
    deleted_at,
  });
  return {
    ...base,
    version: 8,
    records: [...base.records, replay, pending],
    trash: [trashed],
    sourceTables: {
      ...base.sourceTables,
      games: [
        ...base.sourceTables.games,
        {
          id: secondGame,
          owner_id: base.ownerId,
          data: { title: "Continuación" },
          created_at: stamp,
        },
        {
          id: thirdGame,
          owner_id: base.ownerId,
          data: { title: "Precuela" },
          created_at: stamp,
        },
      ],
      playthroughs: [
        ...base.sourceTables.playthroughs,
        play(replay),
        play(pending),
        play(trashed, stamp),
      ],
      data_check_preferences: [],
      data_check_dismissals: [],
      game_series: [
        { id: seriesId, owner_id: base.ownerId, name: "Saga", updated_at: stamp },
        {
          id: emptySeriesId,
          owner_id: base.ownerId,
          name: "Vacía",
          updated_at: stamp,
        },
      ],
      // Stored out of order and with a gap left by a permanently deleted game.
      game_series_members: [
        { owner_id: base.ownerId, series_id: seriesId, game_id: gameId, position: 4 },
        { owner_id: base.ownerId, series_id: seriesId, game_id: thirdGame, position: 0 },
        { owner_id: base.ownerId, series_id: seriesId, game_id: secondGame, position: 2 },
      ],
      member_appearance: {
        member_id: base.ownerId,
        mode: "dark",
        palette: null,
        playthrough_id: recordId,
        accent: "#aabbcc",
      },
    },
  };
}

// Mirrors how the app derives a series from stored rows: members ordered by
// position, progress over active records plus trash.
function seriesView(snapshot: BackupSnapshot, id: string) {
  const gameIds = snapshot.sourceTables.game_series_members
    .filter((row) => row.series_id === id)
    .sort((a, b) => a.position - b.position)
    .map((row) => row.game_id);
  const progress = getSeriesProgress(gameIds, [
    ...snapshot.records,
    ...snapshot.trash,
  ]);
  return {
    gameIds,
    total: progress.total,
    completed: progress.completed,
    next: progress.next?.gameId,
    games: progress.games.map(({ gameId, completed, available }) => ({
      gameId,
      completed,
      available,
    })),
  };
}

it("keeps series progress identical through a version 8 bundle and restore", async () => {
  const original = parseBackupSnapshot(JSON.stringify(seriesSnapshot()));
  const before = seriesView(original, seriesId);
  // Replay does not double count; trashed last completion keeps membership.
  expect(before).toMatchObject({
    gameIds: [thirdGame, secondGame, gameId],
    total: 3,
    completed: 1,
    next: thirdGame,
  });
  expect(before.games[1]).toMatchObject({ completed: false, available: false });

  const bundle = await buildBackupBundle(JSON.stringify(original), runId);
  expect(bundle.manifest.value.sourceVersion).toBe(8);
  const restored = verifyBackupBundle(
    bundle.json.bytes,
    bundle.excel.bytes,
    bundle.manifest.bytes,
  );
  expect(seriesView(restored, seriesId)).toEqual(before);
  expect(seriesView(restored, emptySeriesId)).toMatchObject({
    total: 0,
    completed: 0,
    next: undefined,
  });

  // Restoring the trashed playthrough restores the completion.
  const untrashed = {
    ...restored,
    records: [...restored.records, { ...restored.trash[0], deleted_at: null }],
    trash: [],
  } as BackupSnapshot;
  expect(seriesView(untrashed, seriesId)).toMatchObject({
    completed: 2,
    next: thirdGame,
  });

  const recovery = restoreSql(restored, targetOwner);
  expect(recovery.summary).toMatchObject({
    series: 2,
    seriesMembers: 3,
    trash: 1,
    targetOwner,
  });
  const sql = recovery.sql;
  const order = [
    "insert into public.games",
    "insert into public.game_series ",
    "insert into public.game_series_members",
    "insert into public.playthroughs",
    "insert into public.member_appearance",
  ].map((statement) => sql.indexOf(statement));
  expect(order.every((index) => index >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  const members = JSON.parse(
    sql.match(
      /insert into public\.game_series_members select \* from jsonb_populate_recordset\(null::public\.game_series_members,'(.*)'::jsonb\);/,
    )![1].replaceAll("''", "'"),
  ) as { owner_id: string; game_id: string; position: number }[];
  expect(members.every((row) => row.owner_id === targetOwner)).toBe(true);
  expect(
    members.sort((a, b) => a.position - b.position).map((row) => row.position),
  ).toEqual([0, 2, 4]);
  expect(sql).not.toContain(original.ownerId);
});

it("validates a series backup through the restore script without connecting to a database", async () => {
  const original = parseBackupSnapshot(JSON.stringify(seriesSnapshot()));
  const bundle = await buildBackupBundle(JSON.stringify(original), runId);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gj-series-restore-"));
  try {
    const file = (name: string, bytes: Uint8Array) => {
      const target = path.join(dir, name);
      fs.writeFileSync(target, bytes);
      return target;
    };
    const json = file("backup.json", bundle.json.bytes);
    const excel = file("backup.xlsx", bundle.excel.bytes);
    const manifest = file("backup.manifest.json", bundle.manifest.bytes);
    const output = path.join(dir, "review.sql");
    const stdout = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/restore-backup.ts",
        "--json",
        json,
        "--excel",
        excel,
        "--manifest",
        manifest,
        "--owner",
        targetOwner,
        "--write-sql",
        output,
      ],
      { encoding: "utf8", timeout: 60000 },
    );
    const summary = JSON.parse(stdout.slice(0, stdout.lastIndexOf("}") + 1));
    expect(summary).toMatchObject({
      mode: "dry-run",
      verified: true,
      series: 2,
      seriesMembers: 3,
      targetOwner,
    });
    const sql = fs.readFileSync(output, "utf8");
    expect(sql).toContain("insert into public.game_series_members");
    expect(sql).not.toContain(original.ownerId);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}, 60000);

it("restores pre-series formats without inventing series rows", async () => {
  const legacy = backupFixture();
  for (const version of [3, 6]) {
    const snapshot = parseBackupSnapshot(
      JSON.stringify({
        ...legacy,
        version,
        sourceTables: {
          ...legacy.sourceTables,
          data_check_preferences: [],
          data_check_dismissals: [],
        },
      }),
    );
    const bundle = await buildBackupBundle(JSON.stringify(snapshot), runId);
    const restored = verifyBackupBundle(
      bundle.json.bytes,
      bundle.excel.bytes,
      bundle.manifest.bytes,
    );
    const recovery = restoreSql(restored, targetOwner);
    expect(recovery.summary).toMatchObject({ series: 0, seriesMembers: 0 });
    expect(recovery.sql).not.toContain("insert into public.game_series");
    expect(recovery.sql).toContain("public.game_series_members)");
  }
});
