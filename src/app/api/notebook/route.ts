import { authorized, apiError } from "@/lib/auth";
import { HttpError, databaseError } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import {
  notebookSaveSchema,
  notebookSchema,
} from "@/features/notebook/notebook";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  try {
    const { db, user } = await authorized();
    const { data, error } = await db
      .from("notebooks")
      .select("content")
      .eq("owner_id", user.id)
      .maybeSingle();
    if (error) databaseError(error);

    const state = notebookSchema.safeParse(data ?? { content: "" });
    if (!state.success)
      throw new HttpError(
        "TEMPORARY",
        "No se pudo consultar el cuaderno. Volvé a intentarlo.",
        503,
      );
    return Response.json(state.data, { headers });
  } catch (error) {
    return apiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db } = await authorized();
    const input = notebookSaveSchema.parse(await bodyJson(request));
    const { data, error } = await db.rpc("save_notebook", {
      new_content: input.content,
      expected: input.previous ?? null,
    });
    if (error) databaseError(error);

    const saved = notebookSchema.safeParse({ content: data });
    if (!saved.success)
      throw new HttpError(
        "TEMPORARY",
        "No se pudo confirmar el guardado del cuaderno. Volvé a intentarlo.",
        503,
      );
    // Another stored text means the notes changed elsewhere and were kept.
    if (saved.data.content !== input.content)
      return Response.json(
        {
          error: "El cuaderno cambió en otro lugar.",
          code: "CONFLICT",
          details: saved.data,
        },
        { status: 409, headers },
      );
    return Response.json(saved.data, { headers });
  } catch (error) {
    return apiError(error);
  }
}
