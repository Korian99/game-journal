import { authorized, apiError } from "@/lib/auth";
import { databaseError, trustedData } from "@/lib/api-errors";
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

    const state = trustedData(
      notebookSchema,
      data ?? { content: "" },
      "No se pudo consultar el cuaderno. Volvé a intentarlo.",
    );
    return Response.json(state, { headers });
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

    const saved = trustedData(
      notebookSchema,
      { content: data },
      "No se pudo confirmar el guardado del cuaderno. Volvé a intentarlo.",
    );
    // Another stored text means the notes changed elsewhere and were kept.
    if (saved.content !== input.content)
      return Response.json(
        {
          error: "El cuaderno cambió en otro lugar.",
          code: "CONFLICT",
          details: saved,
        },
        { status: 409, headers },
      );
    return Response.json(saved, { headers });
  } catch (error) {
    return apiError(error);
  }
}
