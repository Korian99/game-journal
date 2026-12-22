# Notebook (Cuaderno)

## Purpose

Cuaderno is mainly for quickly writing down games seen at conferences, many of them not released yet, and then adding those games to the journal while the notes stay in view.

Changes should protect that flow:

1. Write game names in Cuaderno during the conference, one per line.
2. Each line shows **En tu diario** when the journal already has a game with that name. Otherwise it has a search button.
3. The search button opens **Agregar juego** with that name already searched in the store. The part after ` - ` or `(` is left out of the search, so comments can follow the name.
4. Pick the result and save the quick form, which asks only for what Próximos or Lista de deseos shows. If no store lists the game yet, choose **Completar manualmente**; the name is kept.
5. Repeat with the next line. On desktop, Cuaderno stays in view throughout.

Typing a name in **Buscar** and choosing **Buscar «name» en Steam o Nintendo** reaches the same place.

Games picked from the store search go to Próximos by default when the store marks them as upcoming, gives a future release date, or gives no date. The quick form can switch them to Lista de deseos.

## Reminder of a game in progress

**Notas de un juego en curso** shows the saved private reminder of a game marked as Jugando, to read and edit it without opening the game. **Sumar mis notas** adds the notebook text below it. **Guardar recordatorio** saves only the game; **Guardar** saves only the notebook.

## Rules to keep

- Notes that changed elsewhere are never overwritten without asking. A save sends the text the draft started from, and `public.save_notebook` writes only while that is still the stored text. Otherwise Cuaderno shows the saved text and offers **Juntar los dos** (adds the lines saved elsewhere below the draft), **Usar el guardado**, or **Seguir con el mío**.
- A reminder that changed elsewhere is never overwritten without asking which version to keep.
- Unsaved reminder text is kept for each game until the page is reloaded.
- From 1100px wide, Cuaderno is a side panel (`src/components/ui/side-panel.tsx`) and the page narrows to make room. Below that width it is a modal, full screen on phones.
- While the panel is open, dialogs open to its left (`src/components/ui/dialog.tsx`). The panel stays readable, scrollable, and editable.
- Escape pressed inside the notes closes only the notes, never the dialog beside them.
- Closing Cuaderno keeps unsaved text until the page is reloaded. **Guardar** stores it. The browser asks before the page closes with unsaved text, and signing out is refused until it is saved or cleared.
- Saved notes are part of the daily backup (snapshot format 10), the Google Drive copy and the manual JSON export. Copies made before format 10 have no notes.

The flow is covered by `e2e/mocked/notebook/notebook.spec.ts`.
