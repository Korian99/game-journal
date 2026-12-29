import { expect, it } from "vitest";
import * as location from "@/features/journal/journal-location";

it("round trips a Biblioteca detail without changing its filters", () => {
  const id = "20000000-0000-4000-8000-000000000001";
  const state = location.readJournalLocation(`?tab=library&year=all&q=Theme&detail=${id}`, "2026");
  expect(state).toMatchObject({ detailEntry: id, query: "Theme", year: "" });
  expect(location.readJournalLocation(location.writeJournalLocation(state, "", "2026"), "2026")).toEqual(state);
  expect(location.readJournalLocation(`?tab=wishlist&detail=${id}`, "2026")).toMatchObject({ detailEntry: "" });
  expect(location.readJournalLocation("?tab=library&detail=invalid", "2026")).toMatchObject({ detailEntry: "" });
});

it("restores a bookmarked tab, year, search, filters, and sort", () => {
  const state = location.readJournalLocation(
    "?tab=library&year=2025&q=Pok%C3%A9mon&status=completed&platform=Nintendo+DS&sort=rating.desc,title.asc",
    "2026",
  );
  expect(state).toEqual({
    checkCategory: "",
    checkKind: "",
    checkHidden: false,
    suggestionProfile: "priority",
    suggestionHours: "",
    suggestionUnknownEstimates: false,
    compareYear: "",
    estimateTarget: "story",
    focusedEntry: "",
    detailEntry: "",
    notificationId: "",
    notificationOpen: false,
    notificationRead: "unread",
    notificationKind: "",
    view: "library",
    librarySection: "games",
    year: "2025",
    query: "Pokémon",
    status: "completed",
    discount: "",
    access: "",
    review: "",
    platform: "Nintendo DS",
    scale: "",
    sort: [
      { id: "rating", desc: true },
      { id: "title", desc: false },
    ],
  });
});
it("round trips the Series subsection only within Biblioteca", () => {
  const state = location.readJournalLocation(
    "?tab=library&section=series&year=all",
    "2026",
  );
  expect(state).toMatchObject({ view: "library", librarySection: "series" });
  expect(
    location.readJournalLocation(
      location.writeJournalLocation(state, "", "2026"),
      "2026",
    ),
  ).toEqual(state);
  expect(
    location.readJournalLocation("?tab=journal&section=series", "2026"),
  ).toMatchObject({ view: "journal", librarySection: "games" });
  expect(
    location.writeJournalLocation(
      location.readJournalLocation("?tab=settings&section=series", "2026"),
      "",
      "2026",
    ),
  ).toBe("tab=settings");
});
it("defaults Histórico to all years and Biblioteca to the current year", () => {
  expect(location.readJournalLocation("", "2027").year).toBe("2027");
  const history = location.readJournalLocation("?tab=journal", "2027");
  expect(history.year).toBe("");
  expect(location.writeJournalLocation(history, "", "2027")).toBe(
    "tab=journal",
  );
  const explicitHistory = location.readJournalLocation(
    "?tab=journal&year=2024",
    "2027",
  );
  expect(explicitHistory.year).toBe("2024");
  expect(location.writeJournalLocation(explicitHistory, "", "2027")).toBe(
    "tab=journal&year=2024",
  );
  expect(location.readJournalLocation("?tab=upcoming", "2027")).toMatchObject({
    view: "upcoming",
    year: "",
    sort: [
      { id: "year", desc: false },
      { id: "title", desc: false },
    ],
  });
});
it("defaults Histórico to highest Valoración while respecting bookmarked sorts", () => {
  const history = location.readJournalLocation("?tab=journal", "2027");
  expect(history.sort).toEqual([
    { id: "rating", desc: true },
    { id: "title", desc: false },
  ]);
  expect(
    location.readJournalLocation(
      "?tab=journal&sort=period.asc,title.desc",
      "2027",
    ).sort,
  ).toEqual([
    { id: "period", desc: false },
    { id: "title", desc: true },
  ]);
});
it("round trips all years, no sorting, and Unicode platform names", () => {
  const state = location.readJournalLocation(
    "?tab=journal&year=all&platform=Consola+de+Jos%C3%A9&sort=none",
    "2026",
  );
  expect(state.year).toBe("");
  expect(state.sort).toEqual([]);
  const encoded = location.writeJournalLocation(
    state,
    "utm_source=bookmark&tab=library&status=playing",
    "2026",
  );
  expect(new URLSearchParams(encoded).get("utm_source")).toBe("bookmark");
  expect(new URLSearchParams(encoded).has("status")).toBe(false);
  expect(location.readJournalLocation(encoded, "2026")).toEqual(state);
});
it("rejects unknown tabs and sorts, invalid years, and mismatched status filters", () => {
  expect(
    location.readJournalLocation(
      "?tab=invalid&year=hello&status=remembered&sort=price.desc",
      "2026",
    ),
  ).toEqual(location.readJournalLocation("", "2026"));
  expect(
    location.readJournalLocation(
      "?tab=journal&status=wishlist&year=99999&sort=started.desc",
      "2026",
    ),
  ).toEqual(location.readJournalLocation("?tab=journal", "2026"));
  expect(
    location.readJournalLocation(
      "?tab=upcoming&year=2024&status=upcoming",
      "2026",
    ),
  ).toEqual(location.readJournalLocation("?tab=upcoming", "2026"));
  expect(
    location.readJournalLocation(
      "?tab=library&sort=rating.asc,rating.desc",
      "2026",
    ).sort,
  ).toEqual(location.readJournalLocation("", "2026").sort);
});
it("round trips the derived completion category and kind without changing persisted finding kinds", () => {
  const state = location.readJournalLocation(
    "?tab=settings&checkCategory=completion&checkKind=completion",
    "2026",
  );
  expect(state).toMatchObject({
    checkCategory: "completion",
    checkKind: "completion",
  });
  expect(
    location.readJournalLocation(
      location.writeJournalLocation(state, "", "2026"),
      "2026",
    ),
  ).toMatchObject({ checkCategory: "completion", checkKind: "completion" });
});
it("writes compact URLs, omits default filters, and clears inactive-view parameters", () => {
  const defaults = location.readJournalLocation("?tab=journal", "2026");
  expect(location.writeJournalLocation(defaults, "", "2026")).toBe(
    "tab=journal",
  );
  const settings = location.readJournalLocation(
    "?tab=settings&q=old&year=2025&status=playing&platform=PC&sort=rating.desc",
    "2026",
  );
  expect(
    location.writeJournalLocation(
      settings,
      "tab=library&q=old&year=2025&status=playing&platform=PC&sort=rating.desc",
      "2026",
    ),
  ).toBe("tab=settings");
});

it("keeps a bookmarked view through sign-in using a local return path", () => {
  expect(
    location.resolveJournalReturnPath("/?tab=wishlist&platform=PC", "2026"),
  ).toBe("/?tab=wishlist&platform=PC");
  expect(
    location.resolveJournalReturnPath(
      "/?tab=journal&year=all&sort=none",
      "2026",
    ),
  ).toBe("/?tab=journal&sort=none");
});
it("does not accept external or non-journal sign-in destinations", () => {
  for (const target of [
    null,
    "https://example.com/",
    "//example.com/",
    "javascript:alert(1)",
    "/login",
    "/api/records",
  ])
    expect(location.resolveJournalReturnPath(target, "2026")).toBe("/");
});

it.each(["discounted", "not-discounted"])(
  "restores and round trips the wishlist discount filter %s",
  (discount) => {
    const state = location.readJournalLocation(
      "?tab=wishlist&discount=" + discount,
      "2026",
    );
    expect(state).toMatchObject({ view: "wishlist", discount, status: "" });
    expect(
      location.readJournalLocation(
        location.writeJournalLocation(state, "", "2026"),
        "2026",
      ),
    ).toEqual(state);
  },
);
it("replaces the old wishlist status filter rather than retaining it", () => {
  const state = location.readJournalLocation(
    "?tab=wishlist&status=wishlist&discount=discounted",
    "2026",
  );
  expect(state.status).toBe("");
  const params = new URLSearchParams(
    location.writeJournalLocation(state, "status=wishlist", "2026"),
  );
  expect(params.has("status")).toBe(false);
  expect(params.get("discount")).toBe("discounted");
});
it.each(["library", "journal", "upcoming", "settings"])(
  "does not apply wishlist discounts to %s",
  (view) => {
    const state = location.readJournalLocation(
      "?tab=" + view + "&discount=discounted",
      "2026",
    );
    expect(state).toHaveProperty("discount", "");
    expect(
      new URLSearchParams(
        location.writeJournalLocation(state, "discount=discounted", "2026"),
      ).has("discount"),
    ).toBe(false);
  },
);
it("ignores invalid discount filters and omits the default from the URL", () => {
  const state = location.readJournalLocation(
    "?tab=wishlist&discount=invalid",
    "2026",
  );
  expect(state).toHaveProperty("discount", "");
  expect(location.writeJournalLocation(state, "discount=invalid", "2026")).toBe(
    "tab=wishlist",
  );
});

it("persists statistics and notification drawer controls", () => {
  const query =
    "tab=statistics&year=2025&compareYear=2024&estimateTarget=extras&notifications=open&notificationRead=all&notificationType=release-date";
  const state = location.readJournalLocation(query, "2026");
  expect(state.compareYear).toBe("2024");
  expect(state.estimateTarget).toBe("extras");
  expect(state.notificationOpen).toBe(true);
  expect(
    location.readJournalLocation(location.writeJournalLocation(state), "2026"),
  ).toEqual(state);
});

it.each(["with", "without"])(
  "round trips the Diario review filter %s",
  (review) => {
    const state = location.readJournalLocation(
      "?tab=journal&year=all&status=playing&review=" + review,
      "2026",
    );
    expect(state).toHaveProperty("review", review);
    expect(
      location.readJournalLocation(
        location.writeJournalLocation(state, "", "2026"),
        "2026",
      ),
    ).toEqual(state);
  },
);
it("defaults to all reviews and ignores unknown review filters", () => {
  const state = location.readJournalLocation(
    "?tab=journal&review=invalid",
    "2026",
  );
  expect(state).toHaveProperty("review", "");
  expect(
    new URLSearchParams(
      location.writeJournalLocation(state, "review=invalid", "2026"),
    ).has("review"),
  ).toBe(false);
});
it.each(["library", "wishlist", "upcoming", "statistics", "settings"])(
  "removes the Diario review filter from %s",
  (view) => {
    const state = location.readJournalLocation(
      "?tab=" + view + "&review=with",
      "2026",
    );
    expect(state).toHaveProperty("review", "");
    expect(
      new URLSearchParams(
        location.writeJournalLocation(state, "review=with", "2026"),
      ).has("review"),
    ).toBe(false);
  },
);

it("preserves notification and entry targets through sign-in and URLs", () => {
  const id = "10000000-0000-4000-8000-000000000001";
  for (const key of ["notification", "entry"]) {
    const query = "tab=wishlist&" + key + "=" + id;
    const state = location.readJournalLocation(query, "2026");
    expect(location.writeJournalLocation(state, "", "2026")).toBe(query);
    expect(location.resolveJournalReturnPath("/?" + query, "2026")).toBe(
      "/?" + query,
    );
    expect(
      location.writeJournalLocation(
        location.readJournalLocation(
          "?tab=wishlist&" + key + "=invalid",
          "2026",
        ),
        "",
        "2026",
      ),
    ).toBe("tab=wishlist");
  }
});

it.each(["owned", "not-owned", "family"] as const)(
  "round trips the wishlist access filter %s and omits its default",
  (access) => {
    const state = location.readJournalLocation(
      "?tab=wishlist&access=" + access,
      "2026",
    );
    expect(state).toHaveProperty("access", access);
    expect(
      location.readJournalLocation(
        location.writeJournalLocation(state, "", "2026"),
        "2026",
      ),
    ).toEqual(state);
  },
);
it("defaults unknown access to all and removes the wishlist filter from other tabs", () => {
  expect(
    location.readJournalLocation("?tab=wishlist&access=unknown", "2026"),
  ).toHaveProperty("access", "");
  expect(
    location.writeJournalLocation(
      location.readJournalLocation("?tab=wishlist", "2026"),
      "?access=family",
      "2026",
    ),
  ).toBe("tab=wishlist");
  for (const view of ["library", "journal", "upcoming", "settings"]) {
    const state = location.readJournalLocation(
      "?tab=" + view + "&access=family",
      "2026",
    );
    expect(state).toHaveProperty("access", "");
    expect(
      new URLSearchParams(
        location.writeJournalLocation(state, "access=family", "2026"),
      ).has("access"),
    ).toBe(false);
  }
});

it("keeps every view under one menu entry", () => {
  expect(location.menuViewOf("journal")).toBe("library");
  expect(location.menuViewOf("upcoming")).toBe("wishlist");
  for (const view of location.journalViews.filter((view) => !["journal", "upcoming"].includes(view)))
    expect(location.menuViewOf(view)).toBe(view);
});
