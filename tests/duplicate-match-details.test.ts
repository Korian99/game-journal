import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DuplicateMatchDetails } from "../src/features/entries/duplicate-match-details";
import { emptyRecord } from "../src/lib/types";

const render = (changes: object) =>
  renderToStaticMarkup(
    createElement(DuplicateMatchDetails, {
      record: { ...emptyRecord, title: "Known game", ...changes },
      otherPlaythroughs: [],
    }),
  ).replace(/<[^>]+>/g, "|");

it("shows release, hype and priority for a game that was not played yet", () => {
  const text = render({
    status: "upcoming",
    release: "2027-03-12",
    year: 2027,
    hype: "Alto",
    priority: "2",
  });
  expect(text).toMatch(/Lanzamiento\|+12\/03\/2027/);
  expect(text).toMatch(/Hype\|+Alto/);
  expect(text).toMatch(/Prioridad\|+2/);
});

it("leaves out empty fields", () => {
  const text = render({ status: "wishlist" });
  for (const label of ["Hype", "Prioridad", "Empecé", "Terminé", "Hs. jugadas", "Reseña", "Impresiones"])
    expect(text).not.toContain(label);
});
