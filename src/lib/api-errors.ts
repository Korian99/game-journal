import { ZodError, type z } from "zod";

/** A failure we expect, with the text the person reads. */
export class HttpError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The failures that the database functions raise by name. */
const named = {
  UNAUTHORIZED: { status: 401, message: "Iniciá sesión." },
  FORBIDDEN: { status: 403, message: "Tu cuenta todavía no tiene acceso." },
  NOT_FOUND: {
    status: 404,
    message: "Ya no está disponible. Actualizá los datos.",
  },
  CONFLICT: {
    status: 409,
    message:
      "Los datos cambiaron en otro lugar. Actualizalos antes de volver a intentarlo.",
  },
  GONE: {
    status: 410,
    message:
      "La entrada se eliminó. Si sigue en Papelera, restaurala antes de cambiarla.",
  },
};
export function namedError(code: keyof typeof named) {
  return new HttpError(code, named[code].message, named[code].status);
}

/**
 * The one place that turns a failure into a response. Only a ZodError or an
 * HttpError reaches the person as written: anything else is a fault of ours,
 * so it is logged and answered with 500.
 */
export function errorResponse(error: unknown) {
  if (error instanceof ZodError)
    return Response.json(
      {
        error: "Revisá los campos indicados.",
        code: "VALIDATION",
        fieldErrors: Object.fromEntries(
          error.issues.map((issue) => [issue.path.join("."), issue.message]),
        ),
      },
      { status: 400 },
    );
  const failure =
    error instanceof HttpError
      ? error
      : new HttpError(
          "SERVER",
          "Hubo un error en el servidor. Volvé a intentarlo.",
          500,
        );
  if (failure.status >= 500) console.error("[api]", failure.code, error);
  return Response.json(
    { error: failure.message, code: failure.code },
    {
      status: failure.status,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}

export function databaseError(error: {
  message: string;
  code?: string;
}): never {
  const name = /^(CONFLICT|GONE|NOT_FOUND|FORBIDDEN|UNAUTHORIZED)\b/.exec(
    error.message,
  )?.[1];
  if (name) throw namedError(name as keyof typeof named);
  if (error.code === "23505")
    throw new HttpError(
      "CONFLICT",
      "Este registro ya existe. Actualizá la vista antes de continuar.",
      409,
    );
  if (error.code === "42501")
    throw new HttpError("FORBIDDEN", "No tenés acceso a esta operación.", 403);
  if (
    error.code?.startsWith("22") ||
    error.code === "23514" ||
    error.code === "P0001"
  )
    throw new HttpError("VALIDATION", error.message, 400);
  throw new HttpError(
    "TEMPORARY",
    "No se pudo consultar la base de datos. Volvé a intentarlo.",
    503,
    { cause: { code: error.code, message: error.message } },
  );
}

/**
 * Checks data that we stored or that another service sent. A wrong shape there
 * is never the person's mistake, so it must not become a validation error.
 */
export function trustedData<T>(
  schema: z.ZodType<T>,
  value: unknown,
  message = "Los datos guardados no se pudieron leer. Volvé a intentarlo.",
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new HttpError("INVALID_RESPONSE", message, 503, {
      cause: parsed.error,
    });
  return parsed.data;
}
