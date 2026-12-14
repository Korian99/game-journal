import "server-only";
import { databaseError } from "@/lib/api-errors";
import type { authorized } from "@/lib/auth";
import { offersSchema, recordsResponseSchema } from "@/lib/contracts";
import type { InitialJournal } from "./use-journal-data";

/** Reads what the first screen shows, as the signed-in member. */
export async function readJournal({
  db,
  member,
}: Pick<Awaited<ReturnType<typeof authorized>>, "db" | "member">): Promise<InitialJournal> {
  const [records, offers] = await Promise.all([
    db.rpc("list_records"),
    db.from("offers").select("*"),
  ]);
  if (records.error) databaseError(records.error);
  if (offers.error) databaseError(offers.error);
  return {
    ...recordsResponseSchema
      .omit({ offers: true })
      .parse({ records: records.data ?? [], member }),
    offers: offersSchema.parse(offers.data ?? []),
  };
}
