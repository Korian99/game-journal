import { z } from "zod";
import { authorized, apiError } from "@/lib/auth";
import { databaseError, namedError, trustedData } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import {
  newSessionSchema,
  playSessionSchema,
  sessionUpdateSchema,
} from "@/features/sessions/play-sessions";

export const dynamic = "force-dynamic";

const columns = "id,entry_id,played_on,note,hours,created_at";
const headers = { "Cache-Control": "private, no-store" };

function saved(data: unknown) {
  return trustedData(
    playSessionSchema,
    data,
    "No se pudo confirmar la sesión. Volvé a intentarlo.",
  );
}

/** The database returns at most this many rows at once. */
const pageSize = 1000;

/** The sessions of one game, or all of yours for the search. */
export async function GET(request: Request) {
  try {
    const { db, user } = await authorized();
    const asked = new URL(request.url).searchParams.get("entry");
    if (asked === null) {
      const rows: unknown[] = [];
      for (let from = 0, more = true; more; from += pageSize) {
        const { data, error } = await db
          .from("play_sessions")
          .select(columns)
          .eq("owner_id", user.id)
          .order("id")
          .range(from, from + pageSize - 1);
        if (error) databaseError(error);
        rows.push(...(data ?? []));
        more = data?.length === pageSize;
      }
      return Response.json({ sessions: rows.map(saved) }, { headers });
    }
    const entry = z.uuid().parse(asked);
    const { data, error } = await db
      .from("play_sessions")
      .select(columns)
      .eq("owner_id", user.id)
      .eq("entry_id", entry)
      .order("played_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) databaseError(error);
    return Response.json(
      { sessions: (data ?? []).map(saved) },
      { headers },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, user } = await authorized();
    const input = newSessionSchema.parse(await bodyJson(request));
    const { data, error } = await db
      .from("play_sessions")
      .insert({
        owner_id: user.id,
        entry_id: input.entryId,
        played_on: input.played_on,
        note: input.note,
        hours: input.hours,
      })
      .select(columns)
      .single();
    if (error) databaseError(error);
    return Response.json({ session: saved(data) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, user } = await authorized();
    const input = sessionUpdateSchema.parse(await bodyJson(request));
    const { data, error } = await db
      .from("play_sessions")
      .update({
        played_on: input.played_on,
        note: input.note,
        hours: input.hours,
      })
      .eq("id", input.id)
      .eq("owner_id", user.id)
      .select(columns)
      .maybeSingle();
    if (error) databaseError(error);
    if (!data) throw namedError("NOT_FOUND");
    return Response.json({ session: saved(data) }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { db, user } = await authorized();
    const id = z.uuid().parse(new URL(request.url).searchParams.get("id") ?? "");
    const { data, error } = await db
      .from("play_sessions")
      .delete()
      .eq("id", id)
      .eq("owner_id", user.id)
      .select("id")
      .maybeSingle();
    if (error) databaseError(error);
    if (!data) throw namedError("NOT_FOUND");
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return apiError(error);
  }
}
