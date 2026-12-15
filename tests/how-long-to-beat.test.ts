import { expect, it } from "vitest";
import { howLongToBeatUrl } from "../src/lib/journal/how-long-to-beat";

it.each([
  ["DARK SOULS™ III", "https://howlongtobeat.com/?q=DARK%20SOULS%20III"],
  ["Ori & Co: Part 2", "https://howlongtobeat.com/?q=Ori%20%26%20Co%3A%20Part%202"],
  ["  ", null],
])("searches HowLongToBeat for %s", (title, url) => {
  expect(howLongToBeatUrl(title)).toBe(url);
});
