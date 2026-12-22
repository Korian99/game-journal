import { defaultScoringGuide, scoringGuideSchema } from "@/features/settings/scoring-guide";
import { databaseError, trustedData } from "@/lib/api-errors";
import { authorized, apiError } from "@/lib/auth";
import { csvExport, excelExport, type ExportData } from "@/lib/export";
import { formatDateTime } from "@/lib/journal/view-config";
import { seriesListSchema } from "@/features/library/series/series";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type DB = Awaited<ReturnType<typeof authorized>>["db"];
async function readAll(
  db: DB,
  table: "offers" | "price_history",
  owner: string,
) {
  const rows: Record<string, unknown>[] = [];
  let after: string | undefined;
  for (;;) {
    let query = db
      .from(table)
      .select("*")
      .eq("owner_id", owner)
      .order("id", { ascending: true })
      .limit(500);
    if (after) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) databaseError(error);
    if (!data?.length) return rows;
    const next = data[data.length - 1].id;
    if (typeof next !== "string" || (after && next <= after))
      throw Error("No se pudo completar la exportación.");
    rows.push(...data);
    after = next;
  }
}
export async function GET(request: Request) {
  try {
    const { db, user } = await authorized();
    const format = new URL(request.url).searchParams.get("format");
    const { data: records, error } = await db.rpc("list_records");
    if (error) databaseError(error);
    const json = format !== "csv" && format !== "xlsx";
    const [offers, priceHistory, seriesResult, notebook, scoring] = await Promise.all([
      readAll(db, "offers", user.id),
      readAll(db, "price_history", user.id),
      json
        ? db.rpc("get_game_series")
        : Promise.resolve({ data: [], error: null }),
      json
        ? db
            .from("notebooks")
            .select("content")
            .eq("owner_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      db
        .from("scoring_guide")
        .select("score_threshold, meaning")
        .eq("owner_id", user.id)
        .order("score_threshold", { ascending: false }),
    ]);
    if (scoring.error) databaseError(scoring.error);
    if (seriesResult.error) databaseError(seriesResult.error);
    if (notebook.error) databaseError(notebook.error);
    const scoringGuide = trustedData(scoringGuideSchema, {
      entries: scoring.data?.length ? scoring.data : defaultScoringGuide,
    }).entries;
    const exportedAt = new Date().toISOString();
    const data = {
      records: records ?? [],
      offers,
      priceHistory,
      exportedAt,
      scoringGuide,
    } as ExportData;
    const stamp = formatDateTime(exportedAt).replace(
      /^(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2})$/,
      "$3-$2-$1-$4$5",
    );
    const headers = {
      "Cache-Control": "private, no-store",
      "Content-Disposition":
        'attachment; filename="game-journal-' +
        stamp +
        "." +
        (format === "xlsx" ? "xlsx" : format === "csv" ? "csv" : "json") +
        '"',
    };
    if (format === "xlsx")
      return new Response(await excelExport(data), {
        headers: {
          ...headers,
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      });
    if (format === "csv")
      return new Response(csvExport(data), {
        headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
      });
    const series = trustedData(seriesListSchema, seriesResult.data);
    return Response.json(
      { version: 3, ...data, series, notebook: notebook.data?.content ?? "" },
      { headers },
    );
  } catch (e) {
    return apiError(e);
  }
}
