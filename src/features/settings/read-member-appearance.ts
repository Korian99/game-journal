import "server-only";
import type { serverClient } from "@/lib/supabase/server";
import { databaseError } from "@/lib/api-errors";
import { appearancePaletteSchema, type Appearance } from "./appearance-contracts";

export type AppearanceRow = {
  mode: string;
  palette: unknown;
  playthrough_id: string | null;
  accent: string | null;
};

export function appearanceFromRow(row: AppearanceRow | null): Appearance | null {
  if (!row) return null;
  return {
    mode: row.mode === "light" ? "light" : "dark",
    palette: appearancePaletteSchema.safeParse(row.palette).data ?? null,
    game: row.playthrough_id && row.accent
      ? { entryId: row.playthrough_id, color: row.accent }
      : null,
  };
}

export async function readMemberAppearance(
  db: Awaited<ReturnType<typeof serverClient>>,
  memberId: string,
): Promise<Appearance | null> {
  const { data, error } = await db
    .from("member_appearance")
    .select("mode,palette,playthrough_id,accent")
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) databaseError(error);
  return appearanceFromRow(data);
}
