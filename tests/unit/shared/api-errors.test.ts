import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
vi.mock("server-only", () => ({}));
const client = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ serverClient: client }));
import { adminAuthorized, apiError, authorized } from "@/lib/auth";
import { databaseError, HttpError, trustedData } from "@/lib/api-errors";
import { bodyJson } from "@/lib/validation";

const log = vi.spyOn(console, "error");
beforeEach(() => log.mockImplementation(() => {}));
afterEach(() => vi.clearAllMocks());

/** What the person's browser gets when `run` fails. */
async function answer(run: () => unknown) {
  try {
    await run();
  } catch (error) {
    const response = apiError(error);
    return { status: response.status, body: await response.json() };
  }
  throw Error("Nothing failed");
}

it.each([
  ["UNAUTHORIZED", 401, "UNAUTHORIZED"],
  ["FORBIDDEN", 403, "FORBIDDEN"],
  ["CONFLICT: la entrada cambió en otro dispositivo", 409, "CONFLICT"],
  ["CONFLICT stale", 409, "CONFLICT"],
  ["NOT_FOUND", 404, "NOT_FOUND"],
  ["NOT_FOUND: game", 404, "NOT_FOUND"],
  ["GONE", 410, "GONE"],
])(
  "explains the database failure %s in words",
  async (message, status, code) => {
    const { status: answered, body } = await answer(() =>
      databaseError({ message, code: "P0001" }),
    );
    expect(answered).toBe(status);
    expect(body.code).toBe(code);
    // The name is for the code, never for the person.
    expect(body.error).not.toContain(code);
    expect(log).not.toHaveBeenCalled();
  },
);

it("shows a rule that the database explains", async () => {
  expect(
    await answer(() =>
      databaseError({ message: "Título inválido", code: "P0001" }),
    ),
  ).toEqual({
    status: 400,
    body: { error: "Título inválido", code: "VALIDATION" },
  });
});

it("keeps a failure name inside other text from changing the answer", async () => {
  const { body } = await answer(() =>
    databaseError({ message: "relation GONE does not exist", code: "42P01" }),
  );
  expect(body.code).toBe("TEMPORARY");
});

it("logs what the database said when it is out of order", async () => {
  const { status, body } = await answer(() =>
    databaseError({ message: "function x does not exist", code: "42883" }),
  );
  expect(status).toBe(503);
  expect(body.error).not.toContain("function");
  expect(log.mock.calls[0][2]).toMatchObject({
    cause: { code: "42883", message: "function x does not exist" },
  });
});

it("returns actionable field validation errors", async () => {
  const { status, body } = await answer(() =>
    z.object({ title: z.string().min(1) }).parse({ title: "" }),
  );
  expect(status).toBe(400);
  expect(body).toMatchObject({
    code: "VALIDATION",
    fieldErrors: { title: expect.any(String) },
  });
  expect(log).not.toHaveBeenCalled();
});

it("answers a fault of ours with 500, hides its text and logs it", async () => {
  const fault = new TypeError("Cannot read properties of undefined");
  const { status, body } = await answer(() => {
    throw fault;
  });
  expect(status).toBe(500);
  expect(body.code).toBe("SERVER");
  expect(body.error).toMatch(/^Hubo un error en el servidor/);
  expect(log).toHaveBeenCalledWith("[api]", "SERVER", fault);
});

it("does not blame the person for stored data with a wrong shape", async () => {
  const { status, body } = await answer(() =>
    trustedData(z.object({ id: z.string() }), { id: 7 }),
  );
  expect(status).toBe(503);
  expect(body.code).toBe("INVALID_RESPONSE");
  expect(body.fieldErrors).toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
});

it("treats a body that is not JSON as a mistake in the request", async () => {
  const { status, body } = await answer(() =>
    bodyJson(new Request("http://fixture", { method: "POST", body: "{" })),
  );
  expect(status).toBe(400);
  expect(body.code).toBe("VALIDATION");
  expect(body.error).toBe("No se pudieron leer los datos enviados.");
});

it("answers an expected failure as written", async () => {
  expect(
    await answer(() => {
      throw new HttpError("NOT_FOUND", "Página no encontrada.", 404);
    }),
  ).toEqual({
    status: 404,
    body: { error: "Página no encontrada.", code: "NOT_FOUND" },
  });
});

function signedIn(user: object | null, member: object | null) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: member, error: null }),
  };
  client.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: () => query,
  });
}
const member = { id: "owner", role: "member", display_name: "Fixture" };

it("asks for a session, an active account and an administrator", async () => {
  signedIn(null, null);
  expect((await answer(authorized)).status).toBe(401);
  signedIn({ id: "owner" }, null);
  expect((await answer(authorized)).status).toBe(403);
  signedIn({ id: "owner" }, member);
  await expect(authorized()).resolves.toMatchObject({ member });
  expect((await answer(adminAuthorized)).status).toBe(403);
  signedIn({ id: "owner" }, { ...member, role: "admin" });
  await expect(adminAuthorized()).resolves.toMatchObject({
    member: { role: "admin" },
  });
});
