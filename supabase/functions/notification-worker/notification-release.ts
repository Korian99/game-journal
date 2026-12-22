import { argentinaDay } from "./dates.ts";
import { recordRelease, releaseHasArrived } from "./releases.ts";
import type { JournalRecord } from "./types.ts";
type Candidate = Pick<JournalRecord, "year" | "release" | "sourceSnapshot"> & {
  releaseSince: string;
};
export function releaseNotificationDue(
  record: Candidate,
  now = new Date(),
): boolean {
  const release = recordRelease(record),
    since = new Date(record.releaseSince);
  if (release.kind !== "date" || !Number.isFinite(+since)) return false;
  return release.value >= argentinaDay(since) && releaseHasArrived(record, now);
}
