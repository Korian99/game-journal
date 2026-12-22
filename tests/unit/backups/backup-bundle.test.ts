import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { backupFixture, runId } from "../../fixtures/backup";
import { restoreSql } from "@/features/backups/restore";
import {
  buildBackupBundle,
  parseBackupSnapshot,
  verifyBackupBundle,
} from "@/features/backups/bundle";
it("keeps formats 3 through 6 readable without inventing series membership", () => {
  for (const version of [3, 4, 5, 6]) {
    const legacy = backupFixture();
    const parsed = parseBackupSnapshot(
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
    expect(parsed.records[0].status).toBe("completed");
    expect(parsed.sourceTables.game_series).toEqual([]);
    expect(parsed.sourceTables.game_series_members).toEqual([]);
  }
});
it("uses one complete snapshot for JSON and Excel and verifies their exact bytes", async () => {
  const snapshot = backupFixture();
  const bundle = await buildBackupBundle(JSON.stringify(snapshot), runId);
  const restored = verifyBackupBundle(
    bundle.json.bytes,
    bundle.excel.bytes,
    bundle.manifest.bytes,
  );
  expect(restored.sourceTables.playthroughs[0].source_snapshot).toEqual({
    original: "kept",
  });
  expect(restored.records[0].review_details).toBe("PRIVATE REVIEW");
  expect(restored.records[0].reminder).toBe("PRIVATE REMINDER");
  expect(restored.sourceTables.playthroughs[0].data.reminder).toBe("PRIVATE REMINDER");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(bundle.excel.bytes).buffer);
  expect(book.getWorksheet("Juegos")!.rowCount).toBe(2);
  expect(bundle.manifest.value.files.json.sha256).toHaveLength(64);
});
it("rejects modified backup bytes", async () => {
  const bundle = await buildBackupBundle(
    JSON.stringify(backupFixture()),
    runId,
  );
  const modified = Buffer.from(bundle.json.bytes);
  modified[modified.length - 2] ^= 1;
  expect(() =>
    verifyBackupBundle(modified, bundle.excel.bytes, bundle.manifest.bytes),
  ).toThrow(/checksum/i);
});
it("does not export another owner's rows into the backup", async () => {
  const snapshot = backupFixture();
  snapshot.sourceTables.games[0].owner_id =
    "56565656-5656-4656-8656-565656565656";
  await expect(
    buildBackupBundle(JSON.stringify(snapshot), runId),
  ).rejects.toThrow(/propietario/i);
});
it("retains trashed reviews separately in Excel", async () => {
  const snapshot = backupFixture();
  const record = { ...snapshot.records[0], deleted_at: "2026-10-21T07:00:00Z" };
  const source = {
    ...snapshot,
    records: [],
    trash: [record],
    sourceTables: {
      ...snapshot.sourceTables,
      playthroughs: [
        {
          ...snapshot.sourceTables.playthroughs[0],
          deleted_at: record.deleted_at,
        },
      ],
    },
  };
  const bundle = await buildBackupBundle(JSON.stringify(source), runId);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(bundle.excel.bytes).buffer);
  expect(book.getWorksheet("Papelera")!.getRow(2).values).toContain(
    "PRIVATE REVIEW",
  );
});

it("creates identical artifact bytes when a delayed upload retries", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-10-21T10:00:00Z"));
    const first = await buildBackupBundle(
      JSON.stringify(backupFixture()),
      runId,
    );
    vi.setSystemTime(new Date("2026-10-22T12:00:00Z"));
    const next = await buildBackupBundle(
      JSON.stringify(backupFixture()),
      runId,
    );
    expect(next.excel.sha256).toBe(first.excel.sha256);
    expect(next.manifest.sha256).toBe(first.manifest.sha256);
  } finally {
    vi.useRealTimers();
  }
});

it("round-trips version 7 series through JSON, Excel manifest, and owner-remapped restore", async () => {
  const old = backupFixture();
  const seriesId = "56565656-5656-4656-8656-565656565656";
  const snapshot = {
    ...old,
    version: 7 as const,
    sourceTables: {
      ...old.sourceTables,
      data_check_preferences: [],
      data_check_dismissals: [],
      game_series: [
        {
          id: seriesId,
          owner_id: old.ownerId,
          name: "Saga",
          updated_at: "2026-10-21T06:00:00Z",
        },
      ],
      game_series_members: [
        {
          owner_id: old.ownerId,
          series_id: seriesId,
          game_id: old.sourceTables.games[0].id,
          position: 0,
        },
      ],
    },
  };
  const bundle = await buildBackupBundle(JSON.stringify(snapshot), runId);
  const restored = verifyBackupBundle(
    bundle.json.bytes,
    bundle.excel.bytes,
    bundle.manifest.bytes,
  );
  expect(bundle.manifest.value.sourceVersion).toBe(7);
  expect(restored.sourceTables.game_series_members[0].game_id).toBe(
    old.sourceTables.games[0].id,
  );
  const recovery = restoreSql(restored, "78787878-7878-4878-8878-787878787878");
  expect(recovery.sql).toContain("insert into public.game_series_members");
  expect(recovery.sql).toContain("78787878-7878-4878-8878-787878787878");
});

it("rejects a version 8 appearance accent without a selected playthrough", () => {
  const snapshot = backupFixture();
  expect(() => parseBackupSnapshot(JSON.stringify({
    ...snapshot,
    version: 8,
    sourceTables: {
      ...snapshot.sourceTables,
      data_check_preferences: [],
      data_check_dismissals: [],
      game_series: [],
      game_series_members: [],
      member_appearance: {
        member_id: snapshot.ownerId,
        mode: "dark",
        palette: null,
        playthrough_id: null,
        accent: "#aabbcc",
      },
    },
  }))).toThrow(/relaciones incompletas/);
});

it("keeps version 9 play sessions through the bundle and the recovery script", async () => {
  const snapshot = backupFixture();
  const entryId = snapshot.sourceTables.playthroughs[0].id as string;
  const v9 = {
    ...snapshot,
    version: 9,
    sourceTables: {
      ...snapshot.sourceTables,
      data_check_preferences: [],
      data_check_dismissals: [],
      game_series: [],
      game_series_members: [],
      member_appearance: null,
      play_sessions: [
        {
          id: "51515151-5151-4515-8515-515151515151",
          owner_id: snapshot.ownerId,
          entry_id: entryId,
          played_on: "2026-12-16",
          note: "PRIVATE SESSION",
          hours: 2.5,
          created_at: "2026-12-16T22:00:00Z",
          updated_at: "2026-12-16T22:00:00Z",
        },
      ],
    },
  };
  const bundle = await buildBackupBundle(JSON.stringify(v9), runId);
  const restored = verifyBackupBundle(bundle.json.bytes, bundle.excel.bytes, bundle.manifest.bytes);
  expect(restored.sourceTables.play_sessions).toHaveLength(1);
  const recovery = restoreSql(restored, "78787878-7878-4878-8878-787878787878");
  expect(recovery.sql).toContain("insert into public.play_sessions");
  expect(recovery.summary.playSessions).toBe(1);
  expect(recovery.sql.indexOf("insert into public.playthroughs")).toBeLessThan(
    recovery.sql.indexOf("insert into public.play_sessions"),
  );

  // Version 9 must carry the sessions, and each one must belong to a saved entry.
  expect(() =>
    parseBackupSnapshot(JSON.stringify({ ...v9, sourceTables: { ...v9.sourceTables, play_sessions: undefined } })),
  ).toThrow(/version 9/);
  expect(() =>
    parseBackupSnapshot(
      JSON.stringify({
        ...v9,
        sourceTables: {
          ...v9.sourceTables,
          play_sessions: [{ ...v9.sourceTables.play_sessions[0], entry_id: "52525252-5252-4525-8525-525252525252" }],
        },
      }),
    ),
  ).toThrow(/relaciones incompletas/);
  // Older snapshots still read, with no sessions.
  expect(parseBackupSnapshot(JSON.stringify(snapshot)).sourceTables.play_sessions).toEqual([]);
});

it("keeps version 10 notes through the bundle and the recovery script", async () => {
  const snapshot = backupFixture();
  const target = "78787878-7878-4878-8878-787878787878";
  const content = "Hades II\nIt's out; \\ drop";
  const v10 = {
    ...snapshot,
    version: 10,
    sourceTables: {
      ...snapshot.sourceTables,
      data_check_preferences: [],
      data_check_dismissals: [],
      game_series: [],
      game_series_members: [],
      member_appearance: null,
      play_sessions: [],
      notebook: { owner_id: snapshot.ownerId, content },
    },
  };
  const withNotebook = (notebook: unknown) =>
    JSON.stringify({ ...v10, sourceTables: { ...v10.sourceTables, notebook } });
  const bundle = await buildBackupBundle(JSON.stringify(v10), runId);
  const restored = verifyBackupBundle(bundle.json.bytes, bundle.excel.bytes, bundle.manifest.bytes);
  expect(restored.sourceTables.notebook?.content).toBe(content);
  const recovery = restoreSql(restored, target);
  expect(recovery.sql).toContain("insert into public.notebooks(owner_id,content)");
  expect(recovery.sql).toContain("It''s out");
  expect(recovery.summary.notebookCharacters).toBe(content.length);

  // Someone who never wrote a note has none to restore, but the key must be there.
  const empty = parseBackupSnapshot(withNotebook(null));
  expect(restoreSql(empty, target).sql).not.toContain("insert into public.notebooks");
  expect(() => parseBackupSnapshot(withNotebook(undefined))).toThrow(/version 10/);
  expect(() => parseBackupSnapshot(withNotebook({ owner_id: target, content }))).toThrow(/otro propietario/);
  // Older snapshots still read, with no notes.
  expect(parseBackupSnapshot(JSON.stringify(snapshot)).sourceTables.notebook).toBeNull();
});
