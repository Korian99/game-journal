import { authorized, apiError } from "@/lib/auth";
import { parseStoreUrl } from "@/features/stores/price-parser";
import { bodyJson } from "@/lib/validation";
import { databaseError, HttpError } from "@/lib/api-errors";
import { readOffers } from "@/lib/read-offers";
import { z } from "zod";
function storePage(url: string) {
  try {
    return parseStoreUrl(url);
  } catch {
    throw new HttpError(
      "VALIDATION",
      "Usá una página de un juego de Steam o Nintendo compatible.",
    );
  }
}
export async function POST(request: Request) {
  try {
    const { db, user } = await authorized();
    const input = z
      .object({ gameId: z.uuid(), url: z.string().max(2000) })
      .parse(await bodyJson(request));
    const item = storePage(input.url);
    const { data, error } = await db
      .from("offers")
      .insert({
        owner_id: user.id,
        game_id: input.gameId,
        url: item.url,
        store: item.store,
        product: item.product,
        region: item.region,
      })
      .select()
      .single();
    if (error) databaseError(error);
    return Response.json(data);
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request) {
  try {
    const { db } = await authorized();
    const { id, ...input } = z
      .object({
        id: z.uuid(),
        watched: z.boolean().optional(),
        target_price: z.number().nonnegative().nullable().optional(),
      })
      .parse(await bodyJson(request));

    const { data: current, error: readError } = await db
      .from("offers")
      .select("currency")
      .eq("id", id)
      .maybeSingle();
    if (readError) databaseError(readError);
    if (!current)
      throw new HttpError("NOT_FOUND", "Página no encontrada.", 404);
    const { error } = await db
      .from("offers")
      .update({
        ...input,
        ...(input.target_price === undefined
          ? {}
          : {
              target_currency:
                input.target_price === null ? null : current.currency,
            }),
      })
      .eq("id", id);

    if (error) databaseError(error);
    return Response.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
export async function DELETE(request: Request) {
  try {
    const { db } = await authorized();
    const { id } = z.object({ id: z.uuid() }).parse(await bodyJson(request));
    const { error } = await db.from("offers").delete().eq("id", id);
    if (error) databaseError(error);
    return Response.json({ ok: true });
  } catch (e) {
    return apiError(e);
  }
}
export async function GET(request: Request) {
  try {
    const { db } = await authorized();
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return Response.json(await readOffers(db), {
        headers: { "Cache-Control": "private, no-store" },
      });
    }
    const { data, error } = await db
      .from("price_history")
      .select("*")
      .eq("offer_id", id)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (error) databaseError(error);
    return Response.json(data);
  } catch (e) {
    return apiError(e);
  }
}
