import { describe, expect, it } from "vitest";
import { feedItemSchema, type FeedItem } from "@/features/friends/friends";
import { reactionTarget, reactionsOf, withReaction } from "@/features/friends/reactions";

const nico = "10000000-0000-4000-8000-000000000002";
const sofi = "10000000-0000-4000-8000-000000000003";
const one = (emoji: string, by: string, name: string, mine = false) => ({ emoji, by, name, mine });
const post = (kind: "review" | "session", reactions: unknown): FeedItem =>
  feedItemSchema.parse({
    kind, id: "20000000-0000-4000-8000-000000000001", at: "2026-12-29T10:00:00Z", friendId: nico, friend: "Nico",
    title: "Hades II", cover: null, playedOn: "2026-12-29", note: "Hola", reactions,
  });

describe("reactions", () => {
  it("skips the ones it does not know and accepts a post without them", () => {
    expect(post("review", undefined).reactions).toEqual([]);
    expect(post("review", [one("🦄", nico, "Nico"), one("🔥", nico, "Nico")]).reactions).toHaveLength(1);
  });
  it("adds up a card's posts, counting each person once and you last", () => {
    const card = [
      post("review", [one("😮", sofi, "Sofi"), one("🔥", sofi, "Sofi", true), one("🔥", nico, "Nico")]),
      post("session", [one("🔥", nico, "Nico"), one("👍", nico, "Nico")]),
    ];
    expect(reactionsOf(card)).toEqual([
      { emoji: "👍", mine: false, names: ["Nico"] },
      { emoji: "🔥", mine: true, names: ["Nico", "vos"] },
      { emoji: "😮", mine: false, names: ["Sofi"] },
    ]);
  });
  it("reacts to the first post a card shows", () => {
    expect(reactionTarget([post("session", []), post("review", [])]).kind).toBe("review");
  });
  it("adds and takes back only yours", () => {
    const before = post("review", [one("🔥", nico, "Nico")]);
    const after = withReaction(before, "🔥", true);
    expect(reactionsOf([after])).toEqual([{ emoji: "🔥", mine: true, names: ["Nico", "vos"] }]);
    expect(withReaction(after, "🔥", false)).toEqual(before);
  });
});
