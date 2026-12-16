import { authorized, apiError } from "@/lib/auth";
import { readSteamHours } from "@/features/steam-hours/read-steam-hours";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { member } = await authorized();
    // The server holds one Steam account, and it belongs to the administrator.
    if (member.role !== "admin") throw new Error("FORBIDDEN");
    return Response.json(
      { games: await readSteamHours(request.signal) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
