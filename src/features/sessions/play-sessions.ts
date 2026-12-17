import { z } from "zod";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Elegí una fecha.")
  .refine((value) => {
    const date = new Date(value + "T00:00:00Z");
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().startsWith(value) &&
      value >= "1970-01-01" &&
      value <= "2200-12-31"
    );
  }, "Elegí una fecha válida.");

/** Hours typed by hand: empty, or a positive amount up to 24 with "," or ".". */
export const sessionHoursSchema = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    const text = value.trim().replace(",", ".");
    return text === "" ? null : Number(text);
  },
  z
    .number({ message: "Escribí las horas como número, por ejemplo 1,5." })
    .finite()
    .positive("Las horas tienen que ser más de 0.")
    .max(24, "Una sesión puede tener hasta 24 horas.")
    .transform((hours) => Math.round(hours * 100) / 100)
    .nullable(),
);

export const sessionInputSchema = z.strictObject({
  played_on: day,
  note: z
    .string()
    .trim()
    .min(1, "Escribí qué pasó en la sesión.")
    .max(2000, "La nota puede tener hasta 2000 caracteres."),
  hours: sessionHoursSchema,
});

export const newSessionSchema = sessionInputSchema.extend({
  entryId: z.uuid(),
});

export const sessionUpdateSchema = sessionInputSchema.extend({
  id: z.uuid(),
});

export const playSessionSchema = z.object({
  id: z.uuid(),
  entry_id: z.uuid(),
  played_on: day,
  note: z.string(),
  hours: z.coerce.number().nullable(),
  created_at: z.string(),
});
export type PlaySession = z.infer<typeof playSessionSchema>;

export const sessionListSchema = z.object({
  sessions: z.array(playSessionSchema),
});
export const sessionResponseSchema = z.object({ session: playSessionSchema });

/** Newest first; sessions of the same day keep the order they were written. */
export function sortSessions(sessions: readonly PlaySession[]) {
  return [...sessions].sort(
    (a, b) =>
      b.played_on.localeCompare(a.played_on) ||
      b.created_at.localeCompare(a.created_at),
  );
}

export function sessionTotals(sessions: readonly PlaySession[]) {
  const hours = sessions.reduce((sum, session) => sum + (session.hours ?? 0), 0);
  return { count: sessions.length, hours: Math.round(hours * 100) / 100 };
}

const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "16 dic", with the year only when it isn't the current one. */
export function sessionDayLabel(value: string, today = new Date()) {
  const [year, month, dayOfMonth] = value.split("-").map(Number);
  const label = `${dayOfMonth} ${months[month - 1]}`;
  return year === today.getFullYear() ? label : `${label} ${year}`;
}

export function formatSessionHours(hours: number) {
  return `${hours.toLocaleString("es-AR", { maximumFractionDigits: 2 })} h`;
}

/** Today in the browser's own time zone, as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
