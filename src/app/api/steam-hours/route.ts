import { adminAuthorized, apiError } from "@/lib/auth";
import { readSteamHours } from "@/features/steam-hours/read-steam-hours";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    // The server holds one Steam account, and it belongs to the administrator.
    await adminAuthorized();
    return Response.json(
      { games: await readSteamHours(request.signal) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
