# Codebase map

Start with src/app/page.tsx, which checks access and passes the URL state to JournalApp. The main component assembles the page and connects its callbacks; the details live in the modules below.

## Folder guide

```text
src/
  app/                 Pages, layouts, and HTTP endpoints (Next.js routes)
  components/
    ui/                Shared interface primitives, such as dialogs
  features/
    auth/              Login and access UI
    backups/           Copies, recovery, Google Drive, and the manual export
    entries/           Game entry editor and shared badges
    imports/           Spreadsheet and Google import flows
    journal/           Shared application shell, its address (URL state), and collection UI
    library/           Biblioteca modules: games/, history/, series/, and shared collection UI
    notebook/          Shared notebook interface and data (see docs/notebook.md)
    notifications/     Notification drawer, navigation, and read state
    search/            Global search
    sessions/          Play sessions of a game; the entry editor holds the unsaved text
    settings/          Data checks, backups, and account settings
    shared/            Cross-view shared-games UI
    statistics/        Statistics panels, recaps, and export
    stores/            Store editor and shared offer helpers
    suggestions/       Game suggestions
    upcoming/          Upcoming-release mobile details
    wishlist/          Wishlist pricing and display
    ui/                Shared interface primitives, such as dialogs
  hooks/               Reusable stateful hooks
  lib/
    journal/           View rules, summaries, status, and journal types
    supabase/          Browser and server database clients
    ...                Shared types, validation, API helpers, and integrations
```

Put feature-specific UI and domain modules together under `src/features`; use `src/hooks` and `src/lib` for reusable state and calculations shared across features. Route folders under `src/app` define URLs; feature folders do not.

ESLint keeps the folders in one direction, so a change in one screen can't break something that looks unrelated: `src/app` can use everything, `src/features` can't use `src/app`, and `src/lib`, `src/hooks` and `src/components` can't use either. Nothing in `src` imports from `supabase/functions`: a rule that both need is written in `src` and copied with scripts/sync-worker-domain.mjs.

## Frontend responsibilities

| File                                            | Responsibility                                                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| src/features/journal/journal-app.tsx            | Page composition, choosing an entry to edit, and wiring user actions.                                                                       |
| src/features/journal/journal-navigation.tsx     | The side menu and the phone bar, from one list of entries.                                                                                  |
| src/features/journal/journal-topbar.tsx         | The top bar: the current game or the search, Cuaderno, and notifications.                                                                   |
| src/features/library/use-game-page.ts           | Opens and closes the page of a game in Biblioteca, and keeps the place in the list.                                                         |
| src/features/journal/journal-messages.tsx       | Connection and loading warnings, errors, short notices, and the option to undo a deletion.                                                  |
| src/features/entries/use-entry-saving.ts        | Saves an entry, and asks first when it looks like another game.                                                                             |
| src/features/entries/use-entry-removal.ts       | Moves an entry to Papelera, and undoes the last one for ten seconds.                                                                        |
| src/features/journal/use-journal-data.ts         | Loads games, offers, sharing, and notifications; subscribes to Realtime; manages loading, success, and error state.                         |
| src/features/journal/use-journal-location.ts    | Stores the active tab, filters, and sorting in the URL, remembers them for each tab, and refuses to change screen over unsaved work.        |
| src/lib/unsaved-work.ts                         | Lists every kind of unsaved work, with the message each one shows. Every way out of a screen, and signing out, asks here.                   |
| src/features/journal/use-journal-collection.ts  | Applies search, date, status, discount, and platform filters; calculates summaries and filter choices.                                       |
| src/features/journal/journal-columns.tsx        | Defines the table columns and sort behavior for each view.                                                                                  |
| src/features/journal/journal-game-table.tsx     | Renders the sorted desktop rows and mobile cards.                                                                                           |
| src/features/library/cover-cards.css            | Lays out those rows and cards as cover cards, for desktop, narrow windows, and touch screens.                                               |
| src/features/library/game-page.css              | Styles a game's page in Biblioteca as an album sheet, with the cover as a taped photo.                                                      |
| src/features/journal/journal-toolbar.tsx        | Renders search and filter controls.                                                                                                         |
| src/features/library/journal-summary.tsx        | Renders the totals and games per console for the filtered collection.                                                                       |
| src/features/entries/entry-editor.tsx           | Owns the entry draft, form tabs, validation feedback, and deletion confirmation.                                                            |
| src/features/stores/offer-editor.tsx            | Edits an existing store page, its target price, and notification setting.                                                                   |
| src/features/imports/import-review-dialog.tsx   | Shows the import plan and collects conflict resolutions before applying it.                                                                |
| src/features/settings/admin-invite.tsx          | Requests and displays a private invitation link.                                                                                            |

## Shared helpers

- src/lib/api-client.ts: the existing JSON request/response handling, shared by frontend components.
- src/features/stores/format-offer-price.ts: the existing currency formatting for store offers.
- src/lib/journal/journal-types.ts: the entry type, including its game ID, and the shared action callback type.
- src/lib/journal/entry-status.ts: date/status rules. Editing a date can change status; transitioning an existing record to playing/completed fills its matching blank date with today's Argentina date.
- src/lib/validation.ts: runtime validation rules for saved records and page URLs.
- src/lib/dates.ts: every rule about calendar days: today in Argentina, reading and writing dates, and sorting them. Don't write another `Intl.DateTimeFormat` to know which day it is.
- src/features/stores/price-parser.ts: reads store addresses, prices and release dates. src/features/imports/import-plan.ts plans the spreadsheet import.

## Follow a save

1. EntryEditor keeps changes in its local draft, and declares them with `useUnsavedWork` (src/hooks/use-unsaved-work.ts). Any new form does the same: that is what makes the menu, notifications, the Back button, signing out and closing the page ask first.
2. Saving validates the release and pages and applies the existing date/status rule.
3. useEntrySaving sends the entry to /api/records through apiRequest. If it looks like another game, it waits until the person chooses.
4. The server checks membership, validates the request, compares the saved status, and fills a missing start/finish date for a transition to playing/completed before calling the database save function.
5. performAction refreshes the journal after success. The collection hook recalculates the filtered rows and summary.

The components handle presentation, hooks handle state and effects, and small helpers hold reusable calculations. A custom hook is a React function named useSomething; it lets a component reuse stateful logic without putting it inline in the page.

## Backend locations

- src/app/api/**/route.ts: Next.js HTTP endpoints, running on the server.
- supabase/functions/: Deno workers for prices, notifications, and invitations.
- supabase/migrations/: versioned database changes and database functions.

The earlier folder refactor preserved behavior. The additional reliability and app changes are described below.

## Checks

Run npm test for the unit tests, npm run build for the production build, and npm run typecheck for TypeScript. Authenticated browser tests (e2e/authenticated.spec.ts) require a disposable fixture account as described in the README.

Tests live in folders named after the src/features folder they cover:

| Folder              | What it holds                                                                                              | Command               |
| ------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------- |
| `tests/unit/area`   | Rules, API routes and data handling. The areas `shared` and `repository` aren't features.                   | npm test              |
| `e2e/mocked/area`   | Real screens in a browser with made-up API answers. Shared helpers are in `support`.                       | npm run test:browser  |
| `e2e/app.spec.ts`   | Login, invitation and password pages of the built app, and that private pages and APIs reject visitors.     | npm run test:e2e      |
| `tests/database`    | SQL checks against a disposable database, inside transactions that roll back.                              | npm run test:database |

On a pull request, scripts/pick-checks.mjs decides from the changed files if GitHub runs the browser and database tests; the summary of the "Pick checks" job says why. Lint, types, unit tests, the build and the login tests always run, and everything runs on main. When you add a folder, add its rule to that file: a unit test fails until it has one, and also if a suite uses a file whose rule skips that suite.

## Reliability and daily-use improvements

JournalApp still composes the page. The additional feature modules keep new behavior out of the main screen:

- components/games/editor/{main,playthrough,review,more}-tab.tsx render the four editor panels. EntryEditor owns one draft, validates it once, warns on every unsaved close path, and retains it after failed saves. A saving state keeps a spinner/status visible in the sticky dialog header, disables draft fields, and blocks repeated submissions through one shared save guard. Failed saves unlock the preserved draft. Offer price targets share that draft and are validated by Guardar entrada, which sends them with the entry: save_record_with_targets saves both or neither; leaving the target field no longer starts a competing automatic save. Play-date edits derive Período as YYYY or YYYY-YYYY in both the shared draft and save API, including dates filled by status transitions. Manual approximate periods remain available when dates are unchanged. There is no persistent offline queue.
- lib/contracts.ts and lib/imports/contracts.ts define Zod response schemas. TypeScript describes expected values at build time; Zod checks the JSON actually received at runtime.
- lib/resource.ts models independent loading, freshness and errors while retaining successful data. Use load() when nothing changed (first load, returning to the tab): it joins a read that is already running. Use refresh() after any change: a read that began before the change is dropped and made again. useJournalData coalesces Realtime bursts and refreshes only affected resources. A failed notifications request cannot erase the library.
- lib/api-errors.ts is the one place that turns a failure into a response. Throw HttpError (or namedError) with the text the person should read, let Zod errors from the request pass, check stored or external data with trustedData, and pass database errors to databaseError. Anything else is a server fault: it is logged with "[api]" and answered with 500 and a general text. apiRequest throws ApiRequestError, including structured field errors/details.
- lib/journal/duplicates.ts compares normalized titles and canonical store identities, including separately stored offers. Warnings require an explicit choice; existing games are never merged automatically.
- EntryEditor edits status, priority and access through the validated save endpoint and server revision. List quick actions and their trailing column were removed at the owner's request. The shared save endpoint still fills a missing start date on a transition to Jugando, or a missing finish date on a transition to Terminado, using Argentina's calendar date. Nonblank dates and unchanged statuses are preserved.
- lib/journal/statistics.ts calculates Biblioteca year cohorts, unique games, recorded hours, ratings and interpretable estimates. statistics-panel.tsx displays the comparison. Missing/ambiguous values never become zero samples.
- lib/notifications/history.ts and app/api/notifications provide keyset pagination, exact unread counts and owner-scoped read actions. components/notifications/notification-drawer.tsx is the accessible bell drawer; push subscription behavior remains in api/push. lib/notifications/read-state.ts coordinates immediate read updates across the drawer, settings and bell count, with per-action rollback. Notification refreshes wait for pending saves; successful reads stay visible as read if refreshing fails. Read actions refresh only notifications, and the drawer can close while saving.

The URL state also contains statistics controls and notification filters/open state. Refreshing or bookmarking preserves them.

## Recovery and deletion

The game/playthrough separation is retained. playthroughs.deleted_at controls visibility, sharing and worker eligibility. Only controlled trash functions can change deletion state or permanently delete a trashed playthrough. Browser game deletion is revoked to prevent cascades bypassing trash. Imports identify trash matches and require restoration or skipping.

src/features/backups/ contains the manual export, snapshot validation, deterministic JSON/Excel bundles, Drive ownership checks, resumable uploads, worker coordination and recovery SQL generation. Credentials remain on the server and in Vault; public.external_backup_runs contains owner-readable metadata, and private tables hold connections/jobs.

The protected Next Node worker is invoked by Supabase Cron. It exports a saved internal snapshot rather than re-reading changing live tables. A successful copy requires verified JSON, Excel and manifest files.

Follow a save now: editor → Zod request validation → membership/duplicate checks → save_record_result (or save_record_with_targets) → canonical record plus revision in the same transaction → adopt that entry → refresh affected data. A later refresh failure is reported separately from the successful save.

## Repeatable verification

npm run lint, npm run typecheck, npm run check:functions, npm test, npm run build and npm run test:e2e run on every pull request; npm run test:browser and npm run test:database run when the changed files need them (see [Checks](#checks)). Mocked browser tests use real components with synthetic API data; they require no private account.

npm run test:database creates isolated Docker PostgreSQL databases, applies every migration as `postgres` (the role production uses, not a superuser), runs rollback integration tests and restores a simulated external bundle into a second empty database with a new owner. It has no production connection-string option.

node scripts/sync-worker-domain.mjs updates the Deno worker's domain/type copies; --check verifies them in CI. npm run check:functions type-checks supabase/functions with Deno, the runtime they use in Supabase. It reads their packages from node_modules, so a function must import the same version that package.json has.

See improvements-setup.md for exact SQL rollout and real Google authorization/recovery steps. Production SQL, deployment and a real external backup cycle remain separate setup actions.

## Diario

Diario reúne Recuerdo, Jugando, Terminado, No terminado y En pausa. Mantiene el año inicial 2024 y el orden por período; los filtros de estado y reseña y el orden de valoración se guardan en la URL. El filtro de reseña permite todas, con reseña o sin reseña; un cero cuenta como reseña, y la insignia de impresiones no sustituye ese campo. `src/features/library/history/journal-review.tsx` reúne reseña, memorabilidad e impresiones, usando reseña o impresiones numéricas × 10 en la insignia. Los campos originales se conservan sin conversión.

Lista de deseos muestra una única lista: se retiraron las tarjetas repetidas de precios que aparecían debajo de la tabla. Se mantienen prioridad, acceso, precios y descuentos en la lista.

## Guía de reseñas

`lib/scoring-guide.ts` define los valores iniciales y la validación compartida. `components/settings/scoring-guide.tsx` permite consultar y editar la guía desde Configuración y la pestaña Reseña del editor. `app/api/scoring` usa autenticación y persistencia por propietario. JSON, Excel y respaldos completos incluyen las personalizaciones. Ver [scoring-guide.md](scoring-guide.md) para el contrato y rollout pendiente.

## Carga desde una página

Al crear un juego se elige una página de Steam/Nintendo o carga manual. entry-start.tsx consulta el endpoint autenticado api/store-preview; lib/offers/store-preview.ts obtiene y normaliza los campos de tienda sin guardar datos. EntryEditor aplica esos campos al borrador compartido antes de confirmar la creación. Ver [store-page-creation.md](store-page-creation.md).

## Estados vigentes

Se retiró Pendiente. Los juegos nuevos y las importaciones sin estado definido usan Lista de deseos. lib/journal/status-schema.ts acepta el valor heredado backlog y lo interpreta como wishlist en lecturas y guardados; las opciones solo muestran los estados vigentes. La exportación Excel/CSV también usa esa etiqueta. No se modifican filas de producción: los valores antiguos se normalizan al guardar, mientras los respaldos completos conservan sus tablas originales.

## Comentarios debajo de cada juego

Biblioteca y Diario mantienen los datos principales en una fila y muestran Comentarios adicionales en otra fila que abarca todas las columnas visibles. Solo se crea esa fila si hay texto; se conservan los párrafos, la agrupación al ordenar y los bordes entre juegos. En móvil, game-comments.tsx ocupa todo el ancho de la tarjeta. El campo notes sigue definido como columna oculta para conservar los ordenamientos existentes.

## Mejor consola en Diario

La sexta tarjeta de Diario muestra la consola con mayor valoración media dentro de los filtros actuales, siempre que tenga al menos cinco partidas con una única consola registrada y una valoración válida. La cantidad mínima incluye partidas sin puntaje; el promedio usa solo reseñas o, si faltan, impresiones numéricas × 10. Los ceros cuentan. Los empates se resuelven por cantidad de valoraciones y luego por nombre. Sin candidatos aparece “Sin datos suficientes”. Biblioteca conserva Reseña media.

## Etiquetas de emulación

lib/journal/console-labels.ts normaliza las variantes de emulación a Emulador en lecturas, guardados, importaciones, exportaciones tabulares y filtros guardados en URL. La comparación de importaciones normaliza también la base para evitar conflictos causados solo por etiquetas antiguas. Las reseñas y snapshots originales de importación se conservan. La limpieza aprobada del 23/10/2026 unificó seis etiquetas guardadas; otras tres ya eran Emulador.

Notification links use useNotificationNavigation to reveal an active game in its current tab, reset filters that could hide it, and mark the event read in the background. Phone notifications carry the event UUID in the URL; the owner-scoped notifications API resolves it after games load. The selected playthrough UUID persists as entry in the URL, and JournalGameTable scrolls/focuses its visible row or mobile card with an accent highlight. Stale lookups cannot override later navigation; missing active entries show a notice.

La edición directa de escritorio está descrita en docs/desktop-inline-editing.md. inlineFields/inlineCandidate definen los campos y validación; useInlineEditing conserva borrador, revisión y deshacer; components/journal/inline renderiza los controles de escritorio.

Global search lives in components/journal/search/global-search.tsx and lib/journal/search.ts. It searches the full loaded active-records resource independently of list filters, groups replays by gameId, and uses src/features/journal/entry-destination.ts with revealEntry to open the exact playthrough. Notifications reuse the same destination helper. Loading and failed refresh states preserve the distinction between unavailable and empty data. The global search saves no data unless the user explicitly chooses to save an existing inline draft before navigating.

Play dates accept dd/mm/yy or dd/mm/yyyy, with a fixed two-digit-year window of 1950-2049. PlayDateInput keeps raw text while typing and formats on blur; recordSchema normalizes valid play dates to dd/mm/yyyy before saves, including automatic status dates at the records API boundary. Unknown historical text is preserved. The shared dateOrder parser keeps filters, sorting, status transitions, and derived periods consistent.

Mobile quick editing uses components/journal/mobile/quick-editor.tsx and lib/journal/quick-editing.ts. Card bodies have no edit action; a deliberate pencil opens the sheet. useInlineEditing.saveDraft is shared with desktop saves for validation, current-revision checks, canonical response handling, and session Undo. useOverlayHistory guards browser Back without putting private drafts in the URL or history state. EntryEditor accepts initialDraft to transfer quick edits without losing its original baseline. Primary coarse-pointer layouts render these cards even on wide screens.


Suggestions use lib/journal/suggestions.ts for pure eligibility, distinct-game selection, numeric-priority/Hype/title ranking, available-console evidence and strict total-duration filtering. components/journal/suggestions/suggestions-panel.tsx renders three options with explicit navigation and start/resume actions. Access classification lives in lib/journal/ownership.ts and is re-exported by OwnershipBadge for existing callers. The suggestions URL contract uses tab=suggestions, platform, maxHours, estimateTarget and unknownEstimates=include. Browsing remains read-only; start/resume uses useInlineEditing.saveDraft and the existing API date/period/conflict behavior.


Data checks live in lib/journal/data-checks.ts (pure findings, relevant-field fingerprints and typed contracts), components/settings/data-check-panel.tsx and hooks/use-data-check-state.ts. The settings resource loads independently and adopts canonical command responses; failures retain previous state. app/api/data-checks uses owner-scoped RPCs. The additive journal_data_checks migration owns preferences, dismissals, invalidation on relevant edits and format-6 snapshots. Backup parsing/restoration accepts earlier formats and maps the new rows to the explicit recovery owner. See [data-checks.md](data-checks.md) for behavior and rollout ordering.
