import { reactionEmojis, type FeedItem, type Reaction, type ReactionEmoji } from "./friends";

/** The order in which a card shows its posts. */
export const kindOrder: FeedItem["kind"][] = ["started", "finished", "review", "session", "edit"];

/** A card can join several posts. A new reaction goes to the first one it shows. */
export function reactionTarget(card: FeedItem[]) {
  return card.reduce((first, item) =>
    kindOrder.indexOf(item.kind) < kindOrder.indexOf(first.kind) ? item : first,
  );
}

export type ReactionCount = { emoji: ReactionEmoji; mine: boolean; names: string[] };

/** What a card got in all its posts, each person once per emoji. */
export function reactionsOf(card: FeedItem[]): ReactionCount[] {
  const all = card.flatMap((item) => item.reactions);
  return reactionEmojis.flatMap((emoji) => {
    const people = new Map<string, Reaction>();
    for (const one of all) if (one.emoji === emoji) people.set(one.mine ? "me" : one.by, one);
    if (!people.size) return [];
    const mine = people.delete("me");
    const names = [...people.values()].map(({ name }) => name);
    return [{ emoji, mine, names: mine ? [...names, "vos"] : names }];
  });
}

/** The post with your reaction added or taken away. */
export function withReaction(item: FeedItem, emoji: ReactionEmoji, on: boolean): FeedItem {
  const others = item.reactions.filter((one) => !(one.mine && one.emoji === emoji));
  return {
    ...item,
    // The timeline shows your own as "vos", so it needs no id or name yet.
    reactions: on ? [...others, { emoji, by: "me", name: "", mine: true }] : others,
  };
}
