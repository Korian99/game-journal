import { z } from "zod";
import { authorized, apiError } from "@/lib/auth";
import { databaseError, HttpError, trustedData } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import {
  seriesCommandSchema,
  seriesDeleteSchema,
  seriesListSchema,
  seriesRecordSchema,
} from "@/features/library/series/series";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const invalidSeries = "La base de datos devolvió una serie no válida.";
function savedRecord(value: unknown) {
  const row = trustedData(z.record(z.string(), z.unknown()), value, invalidSeries);
  return trustedData(
    seriesRecordSchema,
    {
      id: row.id,
      name: row.name,
      updatedAt: row.updated_at,
      gameIds: row.game_ids,
    },
    invalidSeries,
  );
}
export async function GET() {
  try {
    const { db } = await authorized();
    const { data, error } = await db.rpc("get_game_series");
    if (error) databaseError(error);
    return Response.json(
      trustedData(seriesListSchema, data, invalidSeries),
      { headers },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    const { db } = await authorized();
    const command = seriesCommandSchema.parse(await bodyJson(request));
    const { data, error } = await db.rpc("save_game_series", {
      series_id: command.id ?? null,
      series_name: command.name,
      game_ids: command.gameIds,
      expected_updated_at: command.updatedAt ?? null,
    });
    if (error) databaseError(error);
    return Response.json(savedRecord(data), { headers });
  } catch (error) {
    return apiError(error);
  }
}
export async function DELETE(request: Request) {
  try {
    const { db } = await authorized();
    const command = seriesDeleteSchema.parse(await bodyJson(request));
    const { data, error } = await db.rpc("delete_game_series", {
      series_id: command.id,
      expected_updated_at: command.updatedAt,
    });
    if (error) databaseError(error);
    if (data !== true)
      throw new HttpError(
        "INVALID_RESPONSE",
        "La base de datos no confirmó la eliminación.",
        503,
      );
    return Response.json({ deleted: true }, { headers });
  } catch (error) {
    return apiError(error);
  }
}
