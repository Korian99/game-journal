import { z } from "zod";
import { effectiveCoverUrl, parseCoverImageUrl } from "@/lib/covers";

const id = z.uuid();
const optionalText = z
  .string()
  .nullish()
  .transform((value) => value ?? null);
const optionalNumber = z.number().finite().nullish().transform((value) => value ?? null);

/** What one member shows one friend. All on by default. */
export const friendSwitchesSchema = z.object({
  show_reviews: z.boolean(),
  show_sessions: z.boolean(),
  show_details: z.boolean(),
});
export type FriendSwitches = z.infer<typeof friendSwitchesSchema>;

export const friendSchema = friendSwitchesSchema.extend({
  id,
  name: z.string(),
});
export type Friend = z.infer<typeof friendSchema>;

export const personSchema = z.object({ id, name: z.string() });
export type Person = z.infer<typeof personSchema>;

export const friendTargetSchema = z.object({ friendId: id });
export const friendSwitchUpdateSchema = friendTargetSchema.extend(
  friendSwitchesSchema.partial().shape,
).refine(
  (value) =>
    value.show_reviews !== undefined ||
    value.show_sessions !== undefined ||
    value.show_details !== undefined,
  { message: "Elegí qué mostrar." },
);

export const memberNameSchema = z.object({
  memberId: id.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Escribí un nombre.")
    .max(40, "El nombre puede tener hasta 40 caracteres."),
});

const feedBase = {
  id,
  at: z.string(),
  friendId: id,
  friend: z.string(),
  title: z.string().catch("Sin título"),
  // The database sends the stored cover object; the API sends the resolved URL,
  // which the page parses again, so both shapes are accepted.
  cover: z
    .unknown()
    .transform(
      (value) =>
        (typeof value === "string" ? parseCoverImageUrl(value) : effectiveCoverUrl(value)) ?? null,
    ),
  status: optionalText.catch(null),
  /** Your own post, shown in your timeline next to your friends'. */
  mine: z.boolean().catch(false),
};
export const feedItemSchema = z.discriminatedUnion("kind", [
  z.object({
    ...feedBase,
    kind: z.literal("review"),
    rating: optionalNumber.catch(null),
    reason: optionalText,
    comments: optionalText,
  }),
  z.object({
    ...feedBase,
    kind: z.literal("started"),
    device: optionalText.catch(null),
  }),
  z.object({
    ...feedBase,
    kind: z.literal("finished"),
    device: optionalText.catch(null),
    rating: optionalNumber.catch(null),
  }),
  z.object({
    ...feedBase,
    kind: z.literal("edit"),
    fields: z.array(z.string()).catch([]),
  }),
  z.object({
    ...feedBase,
    kind: z.literal("session"),
    playedOn: z.string(),
    hours: optionalNumber,
    note: z.string(),
  }),
]);
export type FeedItem = z.infer<typeof feedItemSchema>;

const feedCursorSchema = z.object({
  at: z.iso.datetime({ offset: true }),
  kind: z.string().min(1),
  id,
});

/**
 * Where the next page starts, taken from the last post of this one. The time
 * alone would skip posts that share it, so it carries the exact post.
 */
export function feedCursor(rows: unknown[]) {
  const last = rows.flatMap((row) => feedCursorSchema.safeParse(row).data ?? []).at(-1);
  return last ? [last.at, last.kind, last.id].join("|") : null;
}

export const feedQuerySchema = z.object({
  before: z
    .union([
      z
        .string()
        .transform((value) => {
          const [at, kind, id] = value.split("|");
          return { at, kind, id };
        })
        .pipe(feedCursorSchema),
      // Pages opened before the cursor named the post send only its time.
      feedCursorSchema.shape.at.transform((at) => ({ at, kind: null, id: null })),
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** Names of the fields an edit post lists, as the game page calls them. */
export const editedFieldLabels: Record<string, string> = {
  title: "Nombre",
  cover: "Portada",
  year: "Año",
  platforms: "Plataformas",
  device: "Consola",
  status: "Estado",
  period: "Período",
  hours: "Hs. jugadas",
  estimated: "Hs. estimadas",
  memorability: "Memorabilidad",
  impression: "Impresiones",
  focus: "Historia o gameplay",
  replay: "Rejugaría",
  priority: "Prioridad",
  hype: "Hype",
  ownership: "Acceso",
  release: "Lanzamiento",
  scale: "Escala",
  pages: "Páginas",
  reminder: "Recordatorio",
};
