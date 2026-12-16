import { z } from "zod";
import { coverSchema } from "@/lib/covers";

export const storeSearchResultSchema = z.object({
  store: z.enum(["steam", "nintendo"]),
  title: z.string(),
  id: z.string(),
  url: z.url(),
  platform: z.string().optional(),
  cover: coverSchema.optional(),
});

export const storeSearchSchema = z.object({
  results: z.array(storeSearchResultSchema),
});
