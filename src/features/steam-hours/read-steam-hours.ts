import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/api-errors";
import type { SteamGame } from "./contracts";

const ownedGamesSchema = z.object({
  response: z.object({
    games: z
      .array(
        z.object({
          appid: z.number().int().positive(),
          playtime_forever: z.number().min(0).default(0),
        }),
      )
      .optional(),
  }),
});

/** Reads the total played time of every game in the configured Steam account. */
export async function readSteamHours(requestSignal?: AbortSignal): Promise<SteamGame[]> {
  const key = process.env.STEAM_API_KEY?.trim();
  const steamId = process.env.STEAM_PROFILE_ID?.trim();
  if (!key || !/^\d{17}$/.test(steamId ?? ""))
    throw new HttpError(
      "NOT_CONFIGURED",
      "Falta configurar Steam: agregá STEAM_API_KEY y STEAM_PROFILE_ID en el servidor.",
      503,
    );
  const url = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/");
  url.search = new URLSearchParams({
    steamid: steamId!,
    include_played_free_games: "1",
    format: "json",
  }).toString();
  const timeout = AbortSignal.timeout(10000);
  const unavailable = () =>
    new HttpError("TEMPORARY", "No se pudo consultar Steam. Volvé a intentarlo.", 503);
  let response: Response;
  try {
    response = await fetch(url, {
      redirect: "error",
      cache: "no-store",
      signal: requestSignal ? AbortSignal.any([requestSignal, timeout]) : timeout,
      // The header keeps the key out of the address and of any log that stores it.
      headers: { "x-webapi-key": key },
    });
  } catch {
    throw unavailable();
  }
  if (response.status === 401 || response.status === 403)
    throw new HttpError(
      "STEAM_KEY",
      "Steam rechazó la clave. Revisá STEAM_API_KEY en el servidor.",
      502,
    );
  if (!response.ok) throw unavailable();
  const parsed = ownedGamesSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unavailable();
  const { games } = parsed.data.response;
  // Steam answers with an empty object when the account hides its games.
  if (!games)
    throw new HttpError(
      "STEAM_PRIVATE",
      "Steam no mostró tus juegos. En la privacidad de tu perfil, poné los detalles de los juegos en público.",
      409,
    );
  return games
    .filter((game) => game.playtime_forever > 0)
    .map((game) => ({
      appId: String(game.appid),
      hours: Math.max(0.1, Math.round(game.playtime_forever / 6) / 10),
    }));
}
