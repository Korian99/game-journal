import { argentinaDay } from "./dates";
import { recordRelease, releaseHasArrived } from "./releases";
import type { JournalRecord } from "./types";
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
