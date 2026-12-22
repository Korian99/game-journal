import { redirect } from "next/navigation";
import { authorized } from "@/lib/auth";
import {
  readJournalLocation,
  writeJournalLocation,
} from "@/features/journal/journal-location";
import { JournalApp } from "@/features/journal/journal-app";
import { readJournal } from "@/features/journal/read-journal";
import { AppearanceScript } from "@/features/settings/appearance-script";
import { readMemberAppearance } from "@/features/settings/read-member-appearance";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value))
      value.forEach((item) => params.append(key, item));
  }
  const initialLocation = readJournalLocation(params);
  let session: Awaited<ReturnType<typeof authorized>>;
  try {
    session = await authorized();
  } catch {
    const next = "/?" + writeJournalLocation(initialLocation);
    redirect("/login?next=" + encodeURIComponent(next));
  }
  const memberId = session.user.id;
  // Neither read is worth failing the page: the app retries from the browser.
  const [preferences, journal] = await Promise.all([
    readMemberAppearance(session.db, memberId).catch(() => null),
    readJournal(session).catch(() => null),
  ]);
  return (
    <>
      {preferences && <AppearanceScript appearance={preferences} />}
      <JournalApp
        initialLocation={initialLocation}
        initialAppearance={preferences && { memberId, preferences }}
        initialJournal={journal}
      />
    </>
  );
}
