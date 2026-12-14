import { z } from "zod";
import { authorized, apiError } from "@/lib/auth";
import { databaseError, HttpError } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import {
  appearanceGameSchema,
  appearancePatchSchema,
  appearanceSchema,
  type Appearance,
} from "@/features/settings/appearance-contracts";
import {
  appearanceFromRow,
  readMemberAppearance,
} from "@/features/settings/read-member-appearance";

const requestSchema = z.strictObject({
  memberId: z.uuid(),
  patch: appearancePatchSchema,
  expectedGame: appearanceGameSchema.optional(),
}).refine(({ patch, expectedGame }) => !expectedGame || (
  Object.keys(patch).length === 1 && patch.game?.entryId === expectedGame.entryId
));
const initializeSchema = z.strictObject({ memberId: z.uuid(), patch: appearanceSchema });

function respond(memberId: string, preferences: Appearance | null) {
  return Response.json({ memberId, preferences }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  try {
    const { db, user } = await authorized();
    return respond(user.id, await readMemberAppearance(db, user.id));
  } catch (error) {
    return apiError(error);
  }
}

async function save(request: Request, initializeOnly: boolean) {
  try {
    const { db, user } = await authorized();
    const body = await bodyJson(request);
    const { memberId, patch, expectedGame } = initializeOnly
      ? { ...initializeSchema.parse(body), expectedGame: undefined }
      : requestSchema.parse(body);
    if (memberId !== user.id) throw new HttpError("SESSION_CHANGED", "La sesión cambió. Actualizá la página.", 409);
    const { data, error } = await db.rpc("save_member_appearance", {
      patch,
      initialize_only: initializeOnly,
      expected_game: expectedGame ?? null,
    });
    if (error) databaseError(error);
    return respond(user.id, appearanceFromRow(data));
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  return save(request, true);
}
export async function PATCH(request: Request) {
  return save(request, false);
}
