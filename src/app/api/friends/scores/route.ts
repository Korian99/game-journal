import { z } from "zod";
import { authorized, apiError } from "@/lib/auth";
import { databaseError } from "@/lib/api-errors";
import { friendScoreSchema } from "@/features/friends/friends";

export const dynamic = "force-dynamic";

/** Every scored game of the friends who show you their reviews, latest review first. */
export async function GET() {
  try {
    const { db } = await authorized();
    const { data, error } = await db.rpc("read_friend_scores");
    if (error) databaseError(error);
    const scores = z
      .array(z.unknown())
      .catch([])
      .parse(data)
      .flatMap((row) => friendScoreSchema.safeParse(row).data ?? []);
    return Response.json({ scores }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return apiError(error);
  }
}
