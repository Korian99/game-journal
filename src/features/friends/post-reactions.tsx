"use client";
import { SmilePlus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { reactionEmojis, type ReactionEmoji } from "./friends";
import type { ReactionCount } from "./reactions";

const emojiNames: Record<ReactionEmoji, string> = {
  "👍": "Me gusta",
  "🔥": "Buenísimo",
  "😂": "Me divierte",
  "😮": "Me sorprende",
  "😢": "Me entristece",
  "💩": "Una porquería",
};
/** How long a press has to last to show who reacted. */
const holdTime = 450;

function nameList(names: string[]) {
  const text = names.length < 2 ? (names[0] ?? "") : names.slice(0, -1).join(", ") + " y " + names.at(-1);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The reactions at the foot of a post, and the button to add one. */
export function PostReactions({
  reactions,
  canReact,
  online,
  onToggle,
}: {
  reactions: ReactionCount[];
  /** Your own posts only show what they got. */
  canReact: boolean;
  online: boolean;
  /** Adds your reaction, or takes it back. */
  onToggle: (emoji: ReactionEmoji) => Promise<void>;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const saving = useRef(false);
  const [open, setOpen] = useState(false);
  const [named, setNamed] = useState<ReactionEmoji | null>(null);
  const [failed, setFailed] = useState(false);
  const who = reactions.find(({ emoji }) => emoji === named);

  useEffect(() => () => clearTimeout(hold.current), []);
  useEffect(() => {
    if (!open) return;
    picker.current?.scrollIntoView({ block: "nearest" });
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  async function toggle(emoji: ReactionEmoji) {
    // A second press waits for the first one, so both can't cross.
    if (saving.current) return;
    saving.current = true;
    setFailed(false);
    try {
      await onToggle(emoji);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
    }
  }

  if (!canReact && !reactions.length) return null;
  return (
    <div
      ref={root}
      className="post-reactions"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        opener.current?.focus();
      }}
    >
      {reactions.map(({ emoji, mine, names }) => {
        const people = nameList(names);
        return (
          <button
            key={emoji}
            type="button"
            className="post-reaction"
            title={people}
            aria-label={`${emojiNames[emoji]}: ${people}`}
            aria-pressed={canReact ? mine : undefined}
            disabled={canReact && !online}
            onPointerDown={() => {
              held.current = false;
              clearTimeout(hold.current);
              hold.current = setTimeout(() => {
                held.current = true;
                setNamed(emoji);
              }, holdTime);
            }}
            onPointerUp={() => clearTimeout(hold.current)}
            onPointerLeave={() => clearTimeout(hold.current)}
            onPointerCancel={() => clearTimeout(hold.current)}
            onContextMenu={(event) => event.preventDefault()}
            onClick={() => {
              if (held.current) held.current = false;
              else if (canReact) void toggle(emoji);
              else setNamed(named === emoji ? null : emoji);
            }}
          >
            <span aria-hidden="true">{emoji}</span> {names.length}
          </button>
        );
      })}
      {canReact && (
        <button
          ref={opener}
          type="button"
          className="post-reaction post-reaction-add"
          aria-label="Reaccionar"
          title="Reaccionar"
          aria-expanded={open}
          aria-controls={id}
          disabled={!online}
          onClick={() => setOpen(!open)}
        >
          <SmilePlus size={17} aria-hidden="true" />
        </button>
      )}
      {open && (
        <div ref={picker} id={id} className="post-reaction-picker" role="group" aria-label="Elegir una reacción">
          {reactionEmojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={emojiNames[emoji]}
              title={emojiNames[emoji]}
              aria-pressed={reactions.some((one) => one.emoji === emoji && one.mine)}
              onClick={() => {
                setOpen(false);
                opener.current?.focus();
                void toggle(emoji);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
      {who && (
        <p className="post-reaction-names">
          <span aria-hidden="true">{who.emoji}</span> {nameList(who.names)}
        </p>
      )}
      {failed && (
        <p className="post-reaction-names" role="alert">
          No se pudo guardar tu reacción. Probá de nuevo.
        </p>
      )}
    </div>
  );
}
