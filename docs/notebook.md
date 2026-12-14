# Notebook (Cuaderno)

## Purpose

Cuaderno is mainly for quickly writing down games seen at conferences, many of them not released yet, and then adding those games to the journal while the notes stay in view.

Changes should protect that flow:

1. Write game names in Cuaderno during the conference.
2. Type a name in **Buscar** to check whether the journal already has the game.
3. If it does not, choose **Buscar «name» en Steam o Nintendo**. This opens **Agregar juego** with the search already done.
4. Pick the result and save. If no store lists the game yet, choose **Completar manualmente**; the name is kept.
5. Repeat with the next note. Cuaderno stays open throughout.

Games that a store marks as upcoming, or that have a future release date, are saved in Próximos by default.

## Rules to keep

- From 1100px wide, Cuaderno is a side panel (`src/components/ui/side-panel.tsx`) and the page narrows to make room. Below that width it is a modal.
- While the panel is open, dialogs open to its left (`src/components/ui/dialog.tsx`). The panel stays readable, scrollable, and editable.
- Escape pressed inside the notes closes only the notes, never the dialog beside them.
- Closing Cuaderno keeps unsaved text until the page is reloaded. **Guardar** stores it.

The flow is covered by `e2e/mocked/notebook.spec.ts`.
