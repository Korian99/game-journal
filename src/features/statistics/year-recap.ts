import type { JournalEntry } from "@/lib/journal/journal-types";
import { recapMonthName } from "./recap-export";
import { recapFinishDate } from "./recaps";
import { statistics } from "./statistics";

export type YearRecap = {
  /** The three best reviews of the year, as Estadísticas shows them. */
  topGames: JournalEntry[];
  /** Hours recorded on the year's playthroughs. They can include other years. */
  hours: number;
  platforms: { name: string; count: number }[];
  /** Completed playthroughs with a full finish date, from January to December. */
  finishedByMonth: number[];
  /** The longest run of months with a finished game. Months go from 1 to 12. */
  streak: { months: number; from: number; to: number } | null;
};

export function longestMonthStreak(finishedByMonth: number[]): YearRecap["streak"] {
  let longest: YearRecap["streak"] = null;
  let from = 0;
  finishedByMonth.forEach((count, index) => {
    if (!count) {
      from = index + 1;
      return;
    }
    const months = index - from + 1;
    if (months > (longest?.months ?? 0))
      longest = { months, from: from + 1, to: index + 1 };
  });
  return longest;
}

export function streakText(streak: YearRecap["streak"]): string {
  if (!streak) return "Sin meses con juegos terminados";
  const { months, from, to } = streak;
  return months === 1
    ? `Racha más larga: 1 mes con juegos terminados (${recapMonthName(from)})`
    : `Racha más larga: ${months} meses seguidos terminando juegos (${recapMonthName(from)} a ${recapMonthName(to)})`;
}

export function calculateYearRecap(
  records: JournalEntry[],
  year: number,
): YearRecap {
  const { topRated, hours, consoles } = statistics(records, {
    year: String(year),
    target: "story",
  });
  const finishedByMonth = Array.from({ length: 12 }, () => 0);
  for (const record of records) {
    const finish = recapFinishDate(record);
    if (finish?.year === year) finishedByMonth[finish.month - 1]++;
  }
  return {
    topGames: topRated,
    hours,
    platforms: consoles.map(({ name, count }) => ({ name, count })),
    finishedByMonth,
    streak: longestMonthStreak(finishedByMonth),
  };
}
