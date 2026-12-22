import { adminAuthorized, apiError } from "@/lib/auth";
import { HttpError } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";
import { z } from "zod";
export async function POST(request: Request) {
  try {
    const { db } = await adminAuthorized();
    const { email } = z
      .object({ email: z.email() })
      .parse(await bodyJson(request));
    const { data, error } = await db.functions.invoke("account-admin", {
      body: { email, origin: process.env.NEXT_PUBLIC_APP_URL },
    });
    if (error)
      throw new HttpError("TEMPORARY", "No se pudo generar el enlace.", 503, {
        cause: error,
      });
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return apiError(e);
  }
}
