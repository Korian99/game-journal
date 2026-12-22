import { authorized, apiError } from "@/lib/auth";
import { databaseError, HttpError, trustedData } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import {
  friendSchema,
  friendSwitchUpdateSchema,
  friendTargetSchema,
  personSchema,
} from "@/features/friends/friends";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

/** Your friends with what you show each one, and the other people you can add. */
export async function GET() {
  try {
    const { db, user } = await authorized();
    const [members, friendships] = await Promise.all([
      db.from("members").select("id,display_name").eq("active", true).neq("id", user.id),
      db
        .from("friendships")
        .select("friend_id,show_reviews,show_sessions,show_details")
        .eq("member_id", user.id),
    ]);
    if (members.error) databaseError(members.error);
    if (friendships.error) databaseError(friendships.error);
    const switches = new Map(
      (friendships.data ?? []).map((row) => [row.friend_id as string, row]),
    );
    const people = (members.data ?? [])
      .map((row) =>
        trustedData(personSchema, { id: row.id, name: row.display_name }),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
    return Response.json(
      {
        friends: people
          .filter((person) => switches.has(person.id))
          .map((person) => {
            const row = switches.get(person.id)!;
            return trustedData(friendSchema, {
              ...person,
              show_reviews: row.show_reviews,
              show_sessions: row.show_sessions,
              show_details: row.show_details,
            });
          }),
        others: people.filter((person) => !switches.has(person.id)),
      },
      { headers },
    );
  } catch (error) {
    return apiError(error);
  }
}

/** Adds someone back as a friend, in both directions. */
export async function POST(request: Request) {
  try {
    const { db } = await authorized();
    const { friendId } = friendTargetSchema.parse(await bodyJson(request));
    const { error } = await db.rpc("add_friend", { friend: friendId });
    if (error) databaseError(error);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

/** Changes what you show one friend. */
export async function PATCH(request: Request) {
  try {
    const { db, user } = await authorized();
    const { friendId, ...switches } = friendSwitchUpdateSchema.parse(
      await bodyJson(request),
    );
    const { data, error } = await db
      .from("friendships")
      .update(switches)
      .eq("member_id", user.id)
      .eq("friend_id", friendId)
      .select("friend_id")
      .maybeSingle();
    if (error) databaseError(error);
    if (!data)
      throw new HttpError(
        "NOT_FOUND",
        "Esa persona ya no está entre tus amigos.",
        404,
      );
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return apiError(error);
  }
}

/** Ends a friendship: neither side sees the other any more. */
export async function DELETE(request: Request) {
  try {
    const { db } = await authorized();
    const { friendId } = friendTargetSchema.parse(await bodyJson(request));
    const { error } = await db.rpc("remove_friend", { friend: friendId });
    if (error) databaseError(error);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return apiError(error);
  }
}
