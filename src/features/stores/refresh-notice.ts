import { z } from "zod";

const refreshResult = z.object({
  pausedStores: z.array(z.enum(["steam", "nintendo"])),
});
const storeNames = { steam: "Steam", nintendo: "Nintendo" } as const;

/** What to say after asking for prices, including any store that refuses requests for now. */
export function refreshNotice(result: unknown): string {
  const stores = refreshResult.safeParse(result).data?.pausedStores ?? [];
  if (!stores.length) return "Precios consultados.";
  const names = stores.map((store) => storeNames[store]).join(" y ");
  return `${names} no ${stores.length > 1 ? "aceptan" : "acepta"} más consultas por ahora. Se conservan los precios guardados y se vuelve a intentar más tarde.`;
}
