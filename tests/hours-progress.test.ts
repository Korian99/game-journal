import { expect, it } from "vitest";
import { hoursProgress } from "../src/features/library/hours-progress";

it("compares the hours with the longest estimate and marks the others", () => {
  expect(hoursProgress(50, "50 - 100 - 200")).toEqual({ played: 25, marks: [25, 50] });
  expect(hoursProgress(4, "8 h")).toEqual({ played: 50, marks: [] });
});

it("stops at the end of the bar", () => {
  expect(hoursProgress(30, "10")?.played).toBe(100);
});

it.each([
  [null, "10"],
  [5, ""],
  [5, "0"],
  [5, "unas 20"],
])("has nothing to compare for %j and %j", (hours, estimated) => {
  expect(hoursProgress(hours, estimated)).toBeNull();
});
