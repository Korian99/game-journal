import { describe, it, expect } from "vitest";
import {
  parseNintendo,
  parseSteam,
  parseStoreUrl,
  shouldNotify,
} from "@/lib/domain";
describe("store URLs", () => {
  it("keeps Nintendo regional offers separate", () => {
    expect(
      parseStoreUrl(
        "https://www.nintendo.com/es-ar/store/products/test-switch/",
      ).region,
    ).toBe("AR");
    expect(
      parseStoreUrl("https://www.nintendo.com/us/store/products/test-switch/")
        .region,
    ).toBe("US");
  });
  it("rejects SSRF and malformed lookalike hosts", () => {
    for (const url of [
      "http://127.0.0.1/app/1",
      "https://store.steampowered.com.evil.com/app/1",
      "https://www.nintendo.com@evil.com/us/store/products/test/",
      "https://www.nintendo.com:444/us/store/products/test/",
    ])
      expect(() => parseStoreUrl(url)).toThrow();
  });
  it("canonicalizes Steam identity", () =>
    expect(
      parseStoreUrl("https://store.steampowered.com/app/620/Portal_2/?x=y").key,
    ).toBe("steam:620:AR"));
  it("retains an explicit Steam country in canonical URLs", () => {
    const p = parseStoreUrl("https://store.steampowered.com/app/620/?cc=US");
    expect(p.region).toBe("US");
    expect(parseStoreUrl(p.url).key).toBe("steam:620:US");
  });
});
describe("prices", () => {
  it("keeps Steam's raw release label and adds only a validated canonical date", () => {
    const p = parseSteam({
      success: true,
      data: { name: "Known date", release_date: { date: "18 Apr, 2011" } },
    });
    expect(p.release).toBe("18 Apr, 2011");
    expect(p.releaseDate).toBe("2011-04-18");
    expect(
      parseSteam({
        success: true,
        data: { release_date: { date: "To be announced" } },
      }).releaseDate,
    ).toBeUndefined();
  });
  it("preserves Steam currency and zero prices", () => {
    const p = parseSteam({
      success: true,
      data: {
        name: "A",
        is_free: false,
        release_date: { coming_soon: false },
        price_overview: {
          currency: "USD",
          initial: 1000,
          final: 0,
          discount_percent: 100,
        },
      },
    });
    expect(p.price).toBe(0);
    expect(p.currency).toBe("USD");
  });
  it("retains paid Early Access prices", () => {
    const p = parseSteam({
      success: true,
      data: {
        name: "A",
        genres: [{ id: "70" }],
        price_overview: {
          currency: "USD",
          initial: 2000,
          final: 1500,
          discount_percent: 25,
        },
      },
    });
    expect(p.status).toBe("early_access");
    expect(p.price).toBe(15);
  });
  it("does not turn missing data into a free game", () =>
    expect(parseSteam({ success: false }).status).toBe("unavailable"));
  it("reads Nintendo product currency and discounted price", () => {
    const p = parseNintendo(
      '<script type="application/ld+json">' +
        JSON.stringify({
          "@type": "Product",
          name: "Test",
          offers: {
            price: 39.99,
            priceCurrency: "USD",
            url: "https://www.nintendo.com/us/store/products/test-switch/",
          },
        }) +
        "</script>",
      "https://www.nintendo.com/us/store/products/test-switch/",
    );
    expect(p.price).toBe(39.99);
    expect(p.currency).toBe("USD");
  });
  it("rejects an unrelated Nintendo product", () =>
    expect(() =>
      parseNintendo(
        '<script type="application/ld+json">' +
          JSON.stringify({
            "@type": "Product",
            name: "Other",
            url: "https://www.nintendo.com/us/store/products/other/",
            offers: { price: 1, priceCurrency: "USD" },
          }) +
          "</script>",
        "https://www.nintendo.com/us/store/products/test-switch/",
      ),
    ).toThrow());
  it("does not mistake a Nintendo slug prefix for the requested product", () => {
    expect(() =>
      parseNintendo(
        '<script type="application/ld+json">' +
          JSON.stringify({
            "@type": "Product",
            url: "https://www.nintendo.com/us/store/products/test-switch-deluxe/",
            offers: { price: 10, priceCurrency: "USD" },
          }) +
          "</script>",
        "https://www.nintendo.com/us/store/products/test-switch/",
      ),
    ).toThrow();
  });
  it("alerts only on new sales or lower comparable prices", () => {
    expect(
      shouldNotify(null, { price: 10, currency: "USD", discount: 20 }),
    ).toBe(false);
    expect(
      shouldNotify(
        { price: 10, currency: "USD", discount: 20 },
        { price: 10, currency: "USD", discount: 20 },
      ),
    ).toBe(false);
    expect(
      shouldNotify(
        { price: 10, currency: "USD", discount: 0 },
        { price: 8, currency: "USD", discount: 20 },
      ),
    ).toBe(true);
    expect(
      shouldNotify(
        { price: 10, currency: "USD", discount: 0 },
        { price: 8, currency: "ARS", discount: 20 },
      ),
    ).toBe(false);
  });
});
describe("store titles", () => {
  it("normalizes a verified Steam title even when there is no current price", () => {
    expect(
      parseSteam({ success: true, data: { name: "  Portal \n 2  " } }),
    ).toMatchObject({ name: "Portal 2", price: null });
    expect(
      parseSteam({ success: true, data: { name: { unexpected: "object" } } })
        .name,
    ).toBeUndefined();
    expect(
      parseSteam({ success: true, data: { name: " \n " } }).name,
    ).toBeUndefined();
    expect(
      parseSteam({ success: true, data: { name: "a".repeat(301) } }).name,
    ).toBeUndefined();
  });
  it("retains a matching Nintendo product title without inventing a price", () => {
    const url = "https://www.nintendo.com/es-ar/store/products/test-switch/";
    const html =
      '<script type="application/ld+json">' +
      JSON.stringify({
        "@type": "Product",
        url,
        name: "  Nintendo \n Title  ",
        datePublished: "2027-03-05",
      }) +
      "</script>";
    expect(parseNintendo(html, url)).toMatchObject({
      name: "Nintendo Title",
      status: "unavailable",
      price: null,
      currency: null,
      releaseDate: "2027-03-05",
    });
  });
  it("uses a Nintendo release label only from the matching product page", () => {
    const url = "https://www.nintendo.com/es-ar/store/products/test-switch/";
    const html =
      '<script type="application/ld+json">' +
      JSON.stringify({ "@type": "Product", url, name: "Test" }) +
      "</script><h3>Fecha de lanzamiento</h3><div>12 de junio de 2018</div>";
    expect(parseNintendo(html, url).releaseDate).toBe("2018-06-12");
  });
  it("rejects missing or unrelated Nintendo metadata instead of accepting page chrome", () => {
    const url = "https://www.nintendo.com/es-ar/store/products/test-switch/";
    for (const node of [
      { "@type": "Product", url, name: " " },
      {
        "@type": "Product",
        url: url.replace("test-switch", "other-switch"),
        name: "Other game",
      },
    ]) {
      expect(() =>
        parseNintendo(
          '<script type="application/ld+json">' +
            JSON.stringify(node) +
            "</script>",
          url,
        ),
      ).toThrow();
    }
  });
});
