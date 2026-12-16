import { z } from "zod";

export const steamHoursSchema = z.object({
  games: z.array(
    z.object({
      appId: z.string(),
      hours: z.number().min(0).max(100000),
    }),
  ),
});
export type SteamGame = z.infer<typeof steamHoursSchema>["games"][number];
