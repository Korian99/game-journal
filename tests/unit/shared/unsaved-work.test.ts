import { expect, it, vi } from "vitest";
import { createUnsavedWork } from "@/lib/unsaved-work";

it("lets everything through when nothing is unsaved", () => {
  const work = createUnsavedWork();
  expect(work.reasonToStay()).toBe("");
  expect(work.reasonNotToSignOut()).toBe("");
});

it("names what has to be saved before the screen changes", () => {
  const work = createUnsavedWork();
  const saved = work.declare("gameSession");
  expect(work.reasonToStay()).toBe(
    "Guardá o borrá la sesión que escribiste antes de salir de la ficha.",
  );
  expect(work.reasonNotToSignOut()).toBe(
    "Guardá o borrá la sesión que escribiste antes de salir de tu cuenta.",
  );
  saved();
  expect(work.reasonToStay()).toBe("");
});

it("asks for the entry first when its session is unsaved too", () => {
  const work = createUnsavedWork();
  work.declare("gameSession");
  work.declare("game");
  expect(work.reasonToStay()).toBe(
    "Guardá o cancelá la edición antes de salir de la ficha.",
  );
});

it.each(["dialog", "cell", "series", "notebook"] as const)(
  "%s stays through a change of screen, but not after signing out",
  (name) => {
    const work = createUnsavedWork();
    work.declare(name);
    expect(work.reasonToStay()).toBe("");
    expect(work.reasonNotToSignOut()).toContain("antes de salir de tu cuenta.");
  },
);

it("keeps a declaration until every editor that made it is done", () => {
  const work = createUnsavedWork();
  const first = work.declare("dialog");
  const second = work.declare("dialog");
  first();
  first();
  expect(work.has("dialog")).toBe(true);
  second();
  expect(work.has("dialog")).toBe(false);
});

it("tells the screens that show it about each change", () => {
  const work = createUnsavedWork();
  const listener = vi.fn();
  const stop = work.subscribe(listener);
  const saved = work.declare("game");
  saved();
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  work.declare("game");
  expect(listener).toHaveBeenCalledTimes(2);
});
