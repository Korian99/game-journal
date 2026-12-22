import { expect, it } from "vitest";
import { recordSchema } from "@/lib/validation";
import { emptyRecord } from "@/lib/types";
import {
  inlineCandidate,
  inlineUnchanged,
} from "@/features/journal/inline-editing";
import { periodAfterDateEdits } from "@/lib/journal/entry-period";
import { statusAfterDateEdits } from "@/lib/journal/entry-status";

it("canonicalizes valid saved play dates while retaining blank and legacy approximate values", () => {
  const saved = recordSchema.parse({
    ...emptyRecord,
    title: "Fixture",
    started: "31/12/25",
    finished: "2026-01-01",
  });
  expect(saved).toMatchObject({
    started: "31/12/2025",
    finished: "01/01/2026",
  });
  expect(
    recordSchema.parse({
      ...emptyRecord,
      title: "Fixture",
      started: null,
      finished: "No recuerdo",
    }),
  ).toMatchObject({ started: "", finished: "No recuerdo" });
});
it("uses short years for inline saves, derived status/period, and unchanged checks", () => {
  const entry = { ...emptyRecord, title: "Fixture", started: "31/12/2025" };
  expect(inlineUnchanged(entry, "started", "31/12/25")).toBe(true);
  expect(inlineCandidate(entry, "finished", "01/01/26")).toMatchObject({
    started: "31/12/2025",
    finished: "01/01/2026",
    period: "2025-2026",
    status: "completed",
  });
  const draft = { ...entry, finished: "01/01/26" };
  expect(periodAfterDateEdits(draft, entry)).toBe("2025-2026");
  expect(statusAfterDateEdits(draft, entry)).toBe("completed");
  expect(() => inlineCandidate(entry, "finished", "31/02/26")).toThrow();
});
