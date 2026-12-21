import { authorized, apiError } from "@/lib/auth";
import { databaseError } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import { memberNameSchema } from "@/features/friends/friends";
export async function GET() {
  try {
    const { db, user, member } = await authorized();
    const { data: key } = await db.rpc("push_public_key");
    return Response.json(
      {
        email: user.email,
        name: member.display_name,
        role: member.role,
        googleReady: !!(
          process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID &&
          process.env.NEXT_PUBLIC_GOOGLE_API_KEY &&
          process.env.NEXT_PUBLIC_GOOGLE_APP_ID
        ),
        vapidPublicKey: key,
        pushReady: !!key,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(e);
  }
}

/** Renames yourself, or anyone when you are the admin. */
export async function PATCH(request: Request) {
  try {
    const { db, user } = await authorized();
    const { memberId, name } = memberNameSchema.parse(await bodyJson(request));
    const { error } = await db.rpc("set_member_name", {
      target: memberId ?? user.id,
      name,
    });
    if (error) databaseError(error);
    return Response.json({ ok: true, name }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    return apiError(e);
  }
}
