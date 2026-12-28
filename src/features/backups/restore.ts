import { z } from "zod";
import { parseBackupSnapshot, type BackupSnapshot } from "./bundle";
export function restoreSql(
  input: BackupSnapshot | unknown,
  targetOwner: string,
) {
  z.uuid().parse(targetOwner);
  const snapshot = parseBackupSnapshot(JSON.stringify(input));
  const tables = snapshot.sourceTables;
  const owned = <T extends { owner_id: string }>(rows: T[]) =>
    rows.map((row) => ({ ...row, owner_id: targetOwner }));
  const games = owned(tables.games),
    plays = owned(tables.playthroughs);
  const offers = owned(snapshot.offers).map((row) => ({
    ...row,
    watched: false,
    lease_until: null,
  }));
  const notifications = owned(tables.notifications).map((row) => ({
    ...row,
    read_at: new Date().toISOString(),
    delivered_at: new Date().toISOString(),
  }));
  const preferences = tables.notification_preferences
    ? [
        {
          ...tables.notification_preferences,
          owner_id: targetOwner,
          discounts: false,
          targets: false,
          releases: false,
          release_dates: false,
          release_since: new Date().toISOString(),
        },
      ]
    : [];
  const sections: string[] = [
    "-- Game Journal recovery. Review the target connection before executing.",
    "-- Restore into an empty application database. Authentication and sharing are never recreated.",
    "begin;",
    "set local standard_conforming_strings=on;",
    // Restored reviews keep their dates and do not show up as new in friends' feeds.
    "set local game_journal.quiet_reviews='on';",
    "select pg_advisory_xact_lock(hashtextextended('game-journal-restore',0));",
    "do $$ begin",
    " if exists(select 1 from public.games) or exists(select 1 from public.playthroughs) or exists(select 1 from public.offers) or exists(select 1 from public.imports) or exists(select 1 from public.notifications) or exists(select 1 from public.scoring_guide) or exists(select 1 from public.data_check_preferences) or exists(select 1 from public.data_check_dismissals) or exists(select 1 from public.game_series) or exists(select 1 from public.game_series_members) or exists(select 1 from public.play_sessions) or exists(select 1 from public.notebooks where content<>'') then raise exception 'El proyecto de destino no está vacío';end if;",
    " if not exists(select 1 from public.members where id='" +
      targetOwner +
      "'::uuid and active) then raise exception 'Creá primero la cuenta invitada de destino';end if;",
    "end $$;",
  ];
  function insert(
    table: string,
    rows: Record<string, unknown>[],
    suffix = "",
    columns = "",
  ) {
    if (!rows.length) return;
    const json = JSON.stringify(rows).replaceAll("'", "''");
    sections.push(
      "insert into public." +
        table +
        (columns && "(" + columns + ")") +
        " select " +
        (columns || "*") +
        " from jsonb_populate_recordset(null::public." +
        table +
        ",'" +
        json +
        "'::jsonb)" + suffix + ";",
    );
  }
  insert("games", games);
  const series = owned(tables.game_series);
  insert("game_series", series);
  insert("game_series_members", owned(tables.game_series_members));
  insert("playthroughs", plays);
  insert("play_sessions", owned(tables.play_sessions));
  if (tables.member_appearance)
    insert("member_appearance", [{ ...tables.member_appearance, member_id: targetOwner }],
      " on conflict (member_id) do update set mode=excluded.mode,palette=excluded.palette,playthrough_id=excluded.playthrough_id,accent=excluded.accent");
  // Named columns, so the table can gain others that older copies do not have.
  if (tables.notebook)
    insert("notebooks", [{ ...tables.notebook, owner_id: targetOwner }],
      " on conflict (owner_id) do update set content=excluded.content", "owner_id,content");
  insert("offers", offers);
  insert("price_history", owned(snapshot.priceHistory));
  insert("imports", owned(tables.imports));
  insert("scoring_guide", owned(tables.scoring_guide));
  insert("data_check_preferences", owned(tables.data_check_preferences));
  insert("data_check_dismissals", owned(tables.data_check_dismissals));
  insert("notifications", notifications);
  if (preferences.length)
    sections.push(
      "update public.notification_preferences set discounts=false,targets=false,releases=false,release_dates=false,release_since=clock_timestamp() where owner_id='" +
        targetOwner +
        "'::uuid;",
    );
  sections.push("commit;");
  return {
    sql: sections.join("\n") + "\n",
    summary: {
      games: games.length,
      series: series.length,
      seriesMembers: tables.game_series_members.length,
      playthroughs: plays.length,
      trash: plays.filter((row) => row.deleted_at != null).length,
      playSessions: tables.play_sessions.length,
      notebookCharacters: tables.notebook?.content.length ?? 0,
      offers: offers.length,
      priceHistory: snapshot.priceHistory.length,
      imports: tables.imports.length,
      scoringGuide: tables.scoring_guide.length,
      dataCheckPreferences: tables.data_check_preferences.length,
      dataCheckDismissals: tables.data_check_dismissals.length,
      notifications: notifications.length,
      sharingDisabled: tables.shared_entries.length,
      targetOwner,
    },
  };
}
