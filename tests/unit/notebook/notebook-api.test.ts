import { beforeEach, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { GET, PUT } from "@/app/api/notebook/route";
import { namedError } from "@/lib/api-errors";

const owner = "10000000-0000-4000-8000-000000000001";
const maybeSingle = vi.fn(),
  eq = vi.fn(),
  rpc = vi.fn(),
  from = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  maybeSingle.mockResolvedValue({ data: null, error: null });
  eq.mockReturnValue({ maybeSingle });
  from.mockReturnValue({ select: () => ({ eq }) });
  auth.mockResolvedValue({ user: { id: owner }, db: { from, rpc } });
});
const put = (body: unknown) =>
  PUT(
    new Request("http://fixture/api/notebook", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  );

it("loads only the caller's note and returns an empty field when none is saved", async () => {
  let response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ content: "" });
  expect(from).toHaveBeenCalledWith("notebooks");
  expect(eq).toHaveBeenCalledWith("owner_id", owner);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  maybeSingle.mockResolvedValue({
    data: { content: "Personal note" },
    error: null,
  });
  response = await GET();
  expect(await response.json()).toEqual({ content: "Personal note" });
});

it("saves exact plain text over the text it started from and accepts clearing it", async () => {
  const content = "  First line\n<b>Not HTML</b> 🙂\t ";
  rpc.mockResolvedValue({ data: content, error: null });
  const response = await put({ content, previous: "Before" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ content });
  expect(rpc).toHaveBeenCalledWith("save_notebook", {
    new_content: content,
    expected: "Before",
  });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  rpc.mockResolvedValue({ data: "", error: null });
  expect((await put({ content: "", previous: content })).status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith("save_notebook", {
    new_content: "",
    expected: content,
  });
});

it("returns the text saved elsewhere when the save was refused for it", async () => {
  rpc.mockResolvedValue({ data: "From the phone", error: null });
  const response = await put({ content: "Mine", previous: "Before" });
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    error: "El cuaderno cambió en otro lugar.",
    code: "CONFLICT",
    details: { content: "From the phone" },
  });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("still saves for app pages that do not send the previous text", async () => {
  rpc.mockResolvedValue({ data: "Mine", error: null });
  const response = await put({ content: "Mine" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ content: "Mine" });
  expect(rpc).toHaveBeenCalledWith("save_notebook", {
    new_content: "Mine",
    expected: null,
  });
});

it("rejects owner injection and invalid text before writing", async () => {
  for (const body of [
    {},
    null,
    { content: null },
    { content: 12 },
    { content: "Note", owner_id: owner },
    { content: "x".repeat(100001) },
    { content: "Note", previous: null },
    { content: "Note", previous: "x".repeat(100001) },
  ]) {
    expect((await put(body)).status).toBe(400);
  }
  expect(
    (
      await PUT(
        new Request("http://fixture/api/notebook", {
          method: "PUT",
          body: "{",
        }),
      )
    ).status,
  ).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});

it.each(["UNAUTHORIZED", "FORBIDDEN"] as const)(
  "enforces %s for load and save",
  async (reason) => {
    auth.mockRejectedValue(namedError(reason));
    const expected = reason === "UNAUTHORIZED" ? 401 : 403;
    expect((await GET()).status).toBe(expected);
    expect((await put({ content: "Private" })).status).toBe(expected);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  },
);

it("reports database outages without returning empty success", async () => {
  maybeSingle.mockResolvedValue({
    data: null,
    error: { code: "08006", message: "Unavailable" },
  });
  rpc.mockResolvedValue({
    data: null,
    error: { code: "08006", message: "Unavailable" },
  });
  expect((await GET()).status).toBe(503);
  expect((await put({ content: "Keep this draft" })).status).toBe(503);
});

it("refuses malformed database responses", async () => {
  maybeSingle.mockResolvedValue({ data: { content: null }, error: null });
  rpc.mockResolvedValue({ data: null, error: null });
  expect((await GET()).status).toBe(503);
  expect((await put({ content: "Keep this draft" })).status).toBe(503);
});
