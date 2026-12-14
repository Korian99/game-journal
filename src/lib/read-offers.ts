import { databaseError } from "@/lib/api-errors";
import type { authorized } from "@/lib/auth";

type Database = Awaited<ReturnType<typeof authorized>>["db"];

/** Reads the member's store pages, each with the lowest price on record. */
export async function readOffers(db: Database) {
  const { data, error } = await db
    .from("offers")
    .select("*, price_history(price, currency, created_at)")
    .order("price", { referencedTable: "price_history" })
    .limit(1, { referencedTable: "price_history" });
  if (error) databaseError(error);
  return (data ?? []).map(({ price_history, ...offer }) => ({
    ...offer,
    lowest: price_history[0] ?? null,
  }));
}
