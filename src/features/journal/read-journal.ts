import "server-only";
import { databaseError } from "@/lib/api-errors";
import type { authorized } from "@/lib/auth";
import { offersSchema, recordsResponseSchema } from "@/lib/contracts";
import { readOffers } from "@/lib/read-offers";
import type { InitialJournal } from "./use-journal-data";

/** Reads what the first screen shows, as the signed-in member. */
export async function readJournal({
  db,
  member,
}: Pick<Awaited<ReturnType<typeof authorized>>, "db" | "member">): Promise<InitialJournal> {
  const [records, offers] = await Promise.all([
    db.rpc("list_records"),
    readOffers(db),
  ]);
  if (records.error) databaseError(records.error);
  return {
    ...recordsResponseSchema
      .omit({ offers: true })
      .parse({ records: records.data ?? [], member }),
    offers: offersSchema.parse(offers),
  };
}
