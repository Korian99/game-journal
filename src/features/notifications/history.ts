import { z } from "zod";
import { HttpError, trustedData } from "@/lib/api-errors";
import { notificationSchema } from "@/lib/contracts";
const cursorSchema = z.object({
  at: z
    .string()
    .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/),
  id: z.uuid(),
});
function parseCursor(raw: string) {
  try {
    if (raw.length <= 300) return cursorSchema.parse(JSON.parse(raw));
  } catch {
    // Reported below: a broken cursor always gets the same answer.
  }
  throw new HttpError("VALIDATION", "Cursor inválido.");
}
export function notificationQuery(params: URLSearchParams) {
  const read = z.enum(["all", "unread"]).parse(params.get("read") ?? "all");
  const kind = z
    .enum(["", "discount", "target", "release", "release-date", "test"])
    .parse(params.get("kind") ?? "");
  const raw = params.get("cursor");
  return {
    read,
    kind,
    id: params.has("id") ? z.uuid().parse(params.get("id")) : null,
    cursor: raw ? parseCursor(raw) : null,
  };
}
export const notificationPageSchema = z.object({
  items: z.array(notificationSchema),
  unreadCount: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
  checkedAt: z.string(),
});
export function notificationPage(
  rows: unknown[],
  unreadCount: number,
  checkedAt: string,
) {
  const items = trustedData(z.array(notificationSchema), rows).slice(0, 25),
    last = items.at(-1);
  return {
    items,
    unreadCount,
    nextCursor:
      rows.length > 25 && last
        ? JSON.stringify({ at: last.created_at, id: last.id })
        : null,
    checkedAt,
  };
}
