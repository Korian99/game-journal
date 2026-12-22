import { z } from "zod";
import { authorized, apiError } from "@/lib/auth";
import { databaseError } from "@/lib/api-errors";
import { feedCursor, feedItemSchema, feedQuerySchema } from "@/features/friends/friends";

export const dynamic = "force-dynamic";

/** Friends' reviews and play sessions, newest first. Pass `nextBefore` as `before` to page back. */
export async function GET(request: Request) {
  try {
    const { db } = await authorized();
    const params = new URL(request.url).searchParams;
    const query = feedQuerySchema.parse({
      before: params.get("before") ?? undefined,
      limit: params.get("limit") ?? undefined,
    });
    const { data, error } = await db.rpc("read_friend_feed", {
      before: query.before?.at ?? null,
      max_items: query.limit,
      ...(query.before?.kind && {
        before_kind: query.before.kind,
        before_id: query.before.id,
      }),
    });
    if (error) databaseError(error);
    const rows = z.array(z.unknown()).catch([]).parse(data);
    const items = rows.flatMap((row) => {
      const item = feedItemSchema.safeParse(row);
      return item.success ? [item.data] : [];
    });
    return Response.json(
      {
        items,
        nextBefore: rows.length >= query.limit ? feedCursor(rows) : null,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
