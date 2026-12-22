import { expect, it } from "vitest";
import { joinNotes, linesAddedElsewhere } from "../src/features/notebook/join-notes";

it("finds the lines another device saved, in their order", () => {
  expect(
    linesAddedElsewhere("Hades II\nTunic\n\nMina the Hollower", "Hades II\nMetroid", "Hades II"),
  ).toEqual(["Tunic", "Mina the Hollower"]);
});

it("leaves out blank lines and lines that differ only in the space around them", () => {
  expect(linesAddedElsewhere("  Tunic \n   \n", "Tunic", "")).toEqual([]);
});

it("does not bring back a line removed or reworded here", () => {
  expect(linesAddedElsewhere("Old\nTunic\nNew", "Tunic (demo)", "Old\nTunic")).toEqual(["New"]);
});

it("adds the lines below the draft without changing its text", () => {
  expect(joinNotes("  Mine", ["Theirs", "Also theirs"])).toBe("  Mine\nTheirs\nAlso theirs");
  expect(joinNotes("Mine\n", ["Theirs"])).toBe("Mine\nTheirs");
  expect(joinNotes("", ["Theirs"])).toBe("Theirs");
});
