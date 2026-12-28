/**
 * Everything that is typed and not saved yet, or still being saved. An editor
 * declares its own work here (see hooks/use-unsaved-work.ts), and every way out
 * asks here, so a new editor or a new way out never needs its own list.
 *
 * `leaving` is only for work that disappears when the screen changes. The rest
 * stays where it is until the page itself closes.
 */
const works = {
  /** The form of the game open in Biblioteca. */
  game: { fix: "Guardá o cancelá la edición", leaving: "salir de la ficha" },
  /** A cell of the open game, or the open game being saved. */
  gameCell: { fix: "Guardá o cancelá la edición", leaving: "salir de la ficha" },
  gameSession: {
    fix: "Guardá o borrá la sesión que escribiste",
    leaving: "salir de la ficha",
  },
  scoringGuide: {
    fix: "Guardá o cancelá los cambios de la guía",
    leaving: "salir de esta pantalla",
  },
  /** A form in a dialog, which stays open over any screen. */
  dialog: { fix: "Guardá o cancelá la edición" },
  /** The session written from the bar at the top, which stays over any screen. */
  quickSession: { fix: "Guardá o descartá la sesión que escribiste" },
  /** A cell of a list: its bar follows the person to the other screens. */
  cell: { fix: "Guardá o cancelá la edición" },
  series: { fix: "Guardá o cancelá los cambios de la serie" },
  notebook: { fix: "Guardá o borrá lo que escribiste en Cuaderno" },
} satisfies Record<string, { fix: string; leaving?: string }>;

export type UnsavedWork = keyof typeof works;
type Work = { fix: string; leaving?: string };

export function createUnsavedWork() {
  const declared = new Map<symbol, UnsavedWork>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  const current = (): Work[] => {
    const present = new Set(declared.values());
    return (Object.keys(works) as UnsavedWork[])
      .filter((name) => present.has(name))
      .map((name) => works[name]);
  };
  return {
    /** Declares unsaved work, and returns what ends the declaration. */
    declare(work: UnsavedWork) {
      const key = Symbol(work);
      declared.set(key, work);
      changed();
      return () => {
        declared.delete(key);
        changed();
      };
    },
    has: (work: UnsavedWork) => [...declared.values()].includes(work),
    /** Why the screen cannot change yet, or nothing when it can. */
    reasonToStay() {
      const work = current().find(({ leaving }) => leaving);
      return work ? `${work.fix} antes de ${work.leaving}.` : "";
    },
    /** Why the session cannot end yet, or nothing when it can. */
    reasonNotToSignOut() {
      const [work] = current();
      return work ? `${work.fix} antes de salir de tu cuenta.` : "";
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const unsavedWork = createUnsavedWork();
