import { authorized, apiError } from "@/lib/auth";
import { databaseError } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import { reactionTargetSchema } from "@/features/friends/friends";

export const dynamic = "force-dynamic";

async function setReaction(request: Request, active: boolean) {
  try {
    const { db } = await authorized();
    const { kind, id, emoji } = reactionTargetSchema.parse(await bodyJson(request));
    const { error } = await db.rpc("set_feed_reaction", {
      post_kind: kind,
      post: id,
      reaction: emoji,
      active,
    });
    if (error) databaseError(error);
    return Response.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}

/** Adds your reaction to a friend's post. */
export const POST = (request: Request) => setReaction(request, true);

/** Takes it back. */
export const DELETE = (request: Request) => setReaction(request, false);
