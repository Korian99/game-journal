import "server-only";
import { memberSchema } from "./contracts";
import {
  databaseError,
  HttpError,
  namedError,
  trustedData,
} from "./api-errors";
import { serverClient } from "./supabase/server";
export async function authorized() {
  const db = await serverClient();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (
    error &&
    ((error.status && error.status >= 500) ||
      error.name === "AuthRetryableFetchError")
  )
    throw new HttpError(
      "TEMPORARY",
      "No se pudo verificar la sesión. Volvé a intentarlo.",
      503,
    );
  if (error || !user) throw namedError("UNAUTHORIZED");
  const { data: member, error: memberError } = await db
    .from("members")
    .select("*")
    .eq("id", user.id)
    .eq("active", true)
    .maybeSingle();
  if (memberError) databaseError(memberError);
  if (!member) throw namedError("FORBIDDEN");
  return { db, user, member: trustedData(memberSchema, member) };
}

/** Like authorized(), but only for the administrator: features tied to their own accounts. */
export async function adminAuthorized() {
  const session = await authorized();
  if (session.member.role !== "admin") throw namedError("FORBIDDEN");
  return session;
}
export { errorResponse as apiError } from "./api-errors";
