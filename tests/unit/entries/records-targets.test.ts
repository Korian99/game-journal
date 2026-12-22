import { beforeEach, expect, it, vi } from "vitest";
import { emptyRecord } from "@/lib/types";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", async () => ({
  authorized: auth,
  apiError: (await import("@/lib/api-errors")).errorResponse,
}));
import { POST } from "@/app/api/records/route";

const offer = "40000000-0000-4000-8000-000000000001";
const rpc = vi.fn();
const save = (offerTargets?: unknown) =>
  POST(
    new Request("http://fixture/api/records", {
      method: "POST",
      body: JSON.stringify({
        ...emptyRecord,
        title: "Portal 2",
        allowDuplicate: true,
        offerTargets,
      }),
    }),
  );
beforeEach(() => {
  rpc.mockReset().mockImplementation(async (name: string) => ({
    data: name === "list_records" ? [] : { id: "record", gameId: "game" },
    error: null,
  }));
  auth.mockResolvedValue({ db: { rpc } });
});

it("saves the entry and its target prices in one call", async () => {
  const targets = [{ id: offer, target_price: 8.5 }];
  expect((await save(targets)).status).toBe(200);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    "list_records",
    "save_record_with_targets",
  ]);
  expect(rpc.mock.calls[1][1]).toMatchObject({
    input: { title: "Portal 2" },
    record_id: null,
    expected: null,
    targets,
  });
  // The entry itself never stores them.
  expect(rpc.mock.calls[1][1].input).not.toHaveProperty("offerTargets");
});

it.each([undefined, []])(
  "saves only the entry when no price changed",
  async (targets) => {
    expect((await save(targets)).status).toBe(200);
    expect(rpc.mock.calls[1][0]).toBe("save_record_result");
    expect(rpc.mock.calls[1][1]).not.toHaveProperty("targets");
  },
);

it.each([
  { id: offer, target_price: -1 },
  { id: offer, target_price: "8" },
  { id: "not-an-id", target_price: 8 },
])("refuses the wrong target %o before saving", async (target) => {
  expect((await save([target])).status).toBe(400);
  expect(rpc).not.toHaveBeenCalledWith(
    expect.stringContaining("save"),
    expect.anything(),
  );
});
