import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { JournalApp } from "../../src/features/journal/journal-app";
import { AppearanceScript } from "../../src/features/settings/appearance-script";
import type { InitialJournal } from "../../src/features/journal/use-journal-data";
import type { MemberAppearance } from "../../src/features/settings/use-member-appearance";
import "../../src/app/globals.css";
if (!localStorage.getItem("journal-library-layout")) {
  localStorage.setItem("journal-library-layout", "list");
}
const root = document.getElementById("root")!;
// Stands in for the appearance that the real page reads on the server.
const initialAppearance = JSON.parse(
  sessionStorage.getItem("fixture-server-appearance") ?? "null",
) as MemberAppearance | null;
// Stands in for the games and prices that the real page reads on the server.
const initialJournal = JSON.parse(
  sessionStorage.getItem("fixture-server-journal") ?? "null",
) as InitialJournal | null;
const app = (
  <>
    {initialAppearance && <AppearanceScript appearance={initialAppearance.preferences} />}
    <JournalApp initialAppearance={initialAppearance} initialJournal={initialJournal} />
  </>
);
if (new URLSearchParams(location.search).has("ssrHydration")) {
  const savedLayout = localStorage.getItem("journal-library-layout");
  localStorage.removeItem("journal-library-layout");
  root.innerHTML = renderToString(app);
  if (savedLayout !== null)
    localStorage.setItem("journal-library-layout", savedLayout);
  (window as Window & { __journalServerList?: boolean }).__journalServerList =
    !!root.querySelector(".notebook-entry-list");
  (window as Window & { __journalServerTable?: boolean }).__journalServerTable =
    !!root.querySelector(".journal-desktop-table");
  (window as Window & { __journalHydrationErrors?: string[] }).__journalHydrationErrors = [];
  hydrateRoot(root, app, {
    onRecoverableError(error) {
      (window as Window & { __journalHydrationErrors?: string[] })
        .__journalHydrationErrors?.push(
          error instanceof Error ? error.message : String(error),
        );
    },
  });
} else {
  createRoot(root).render(app);
}
