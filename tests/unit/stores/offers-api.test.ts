import { beforeEach, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { PATCH } from "@/app/api/offers/route";

const id = "10000000-0000-4000-8000-000000000001";
const update = vi.fn();
const change = (body: unknown) =>
  PATCH(
    new Request("http://fixture/api/offers", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  );
beforeEach(() => {
  vi.clearAllMocks();
  const query = {
    update: (values: unknown) => {
      update(values);
      return query;
    },
    eq: () => query,
    select: () => query,
    maybeSingle: async () => ({ data: { id }, error: null }),
  };
  auth.mockResolvedValue({ db: { from: () => query } });
});

it("changes only the discount alert of a page", async () => {
  expect((await change({ id, watched: false, price: 1 })).status).toBe(200);
  expect(update).toHaveBeenCalledExactlyOnceWith({ watched: false });
});
it("rejects a target price instead of ignoring it, because it is saved with the entry", async () => {
  expect((await change({ id, target_price: 10 })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});
