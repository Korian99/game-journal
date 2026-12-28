import { describe, expect, it } from "vitest";
import { journalPlaces } from "@/features/friends/journal-places";

describe("journalPlaces", () => {
  const places = journalPlaces([
    { title: "Hades II", status: "wishlist" },
    { title: "Hades II", status: "playing" },
    { title: "Pokémon Pokopia", status: "upcoming" },
    { title: "Celeste", status: "completed" },
    { title: "Celeste", status: "wishlist" },
    { title: "Chrono Trigger", status: "remembered" },
    { title: "Astro Bot", status: "wishlist" },
  ]);
  it("names the list each game is in", () => {
    expect(places.of("Astro Bot")).toBe("En tu Lista de deseos");
    expect(places.of("Pokémon Pokopia")).toBe("En tus Próximos");
    expect(places.of("Chrono Trigger")).toBe("En tu Biblioteca");
    expect(places.of("Metroid Dread")).toBeNull();
  });
  it("prefers Biblioteca for a game that is in two lists", () => {
    expect(places.of("Hades II")).toBe("En tu Biblioteca");
    expect(places.of("Celeste")).toBe("En tu Biblioteca");
  });
  it("ignores accents, case and symbols", () => {
    expect(places.of("POKEMON: Pokopia™")).toBe("En tus Próximos");
  });
});
