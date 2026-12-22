import { expect, it, vi } from "vitest";
import { createResource } from "@/lib/resource";

/** A loader whose answers arrive when the test sends them. */
function heldLoader() {
  const answers: ((value: number[]) => void)[] = [];
  const loader = vi.fn(
    () => new Promise<number[]>((resolve) => answers.push(resolve)),
  );
  return { loader, answers };
}

it("keeps the last data after refresh failure", async () => {
  let fail = false;
  const r = createResource([1], async () => {
    if (fail) throw Error("unavailable");
    return [2];
  });
  await r.load();
  fail = true;
  await r.load();
  expect(r.getSnapshot()).toMatchObject({
    data: [2],
    status: "stale",
    error: "unavailable",
  });
});
it("coalesces overlapping loads", async () => {
  const { loader, answers } = heldLoader();
  const r = createResource([] as number[], loader);
  const first = r.load(),
    second = r.load();
  expect(loader).toHaveBeenCalledTimes(1);
  answers[0]([3]);
  await Promise.all([first, second]);
  expect(r.getSnapshot().data).toEqual([3]);
});
it("does not replace a canonical save with an older in-flight response", async () => {
  const { loader, answers } = heldLoader();
  const r = createResource([] as number[], loader);
  const loading = r.load();
  r.setData([9]);
  answers[0]([1]);
  await loading;
  expect(r.getSnapshot().data).toEqual([9]);
});
it("reads again after a change that happened during a read", async () => {
  const { loader, answers } = heldLoader();
  const r = createResource([] as number[], loader);
  const seen: number[][] = [];
  r.subscribe(() => seen.push(r.getSnapshot().data));
  void r.load();
  // Something changes on the server here, after the read began.
  let done = false;
  const refreshed = r.refresh().then(() => (done = true));
  answers[0]([1]);
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  // The old answer is never shown, and the refresh is not over yet.
  expect(done).toBe(false);
  expect(seen.flat()).not.toContain(1);
  answers[1]([2]);
  await refreshed;
  expect(r.getSnapshot()).toMatchObject({ data: [2], status: "ready" });
});
it("joins several changes during one read into one more read", async () => {
  const { loader, answers } = heldLoader();
  const r = createResource([] as number[], loader);
  const all = [r.load(), r.refresh(), r.refresh(), r.load()];
  answers[0]([1]);
  await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
  answers[1]([2]);
  await Promise.all(all);
  expect(loader).toHaveBeenCalledTimes(2);
  expect(r.getSnapshot().data).toEqual([2]);
});
it("reads right away when no read is running, also after a failure", async () => {
  const loader = vi
    .fn<() => Promise<number[]>>()
    .mockImplementationOnce(() => {
      throw Error("broken");
    })
    .mockResolvedValue([5]);
  const r = createResource([] as number[], loader);
  await r.refresh();
  expect(r.getSnapshot()).toMatchObject({ status: "error", error: "broken" });
  await r.refresh();
  expect(r.getSnapshot()).toMatchObject({ data: [5], status: "ready" });
});
