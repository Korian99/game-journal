import { expect, it } from "vitest";
import { reminderForSave } from "../src/lib/journal/record-reminder";
import { journalEntrySchema } from "../src/lib/contracts";
import { feedItemSchema } from "../src/features/friends/friends";

it("preserves a saved reminder for older clients but accepts an explicit clear", () => {
  expect(reminderForSave(undefined, "Check route", false)).toBe("Check route");
  expect(reminderForSave("", "Check route", true)).toBe("");
  expect(reminderForSave("New note", "Old note", true)).toBe("New note");
});

it("does not backfill reminders from legacy review comments or include reminders in friends' posts", () => {
  const legacy = journalEntrySchema.parse({
    title: "Old game",
    status: "playing",
    notes: "Old review",
  });
  expect(legacy).toMatchObject({ review_details: "Old review", reminder: "" });
  const shared = feedItemSchema.parse({
    kind: "review",
    id: "20000000-0000-4000-8000-000000000001",
    at: "2026-12-21T10:00:00Z",
    friendId: "10000000-0000-4000-8000-000000000002",
    friend: "Owner",
    title: "Shared game",
    cover: null,
    status: "completed",
    rating: null,
    reason: null,
    comments: null,
    reminder: "Private reminder",
  });
  expect(shared).not.toHaveProperty("reminder");
});
