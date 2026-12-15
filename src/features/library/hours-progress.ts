import { estimateHours, estimateTargets, type EstimateTarget } from "@/features/statistics/statistics";

/** Percentages of the longest estimate, or null when there is nothing to compare. */
export function hoursProgress(hours: number | null, estimated: string) {
  const estimates = (Object.keys(estimateTargets) as EstimateTarget[]).flatMap(
    (target) => estimateHours(estimated, target) ?? [],
  );
  const longest = estimates.at(-1);
  if (hours == null || !longest) return null;
  return {
    played: Math.min(100, (hours / longest) * 100),
    marks: estimates.slice(0, -1).map((value) => (value / longest) * 100),
  };
}
