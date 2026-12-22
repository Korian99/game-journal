import { load } from "cheerio";
import {
  parseNintendo,
  parseSteam,
  parseStoreUrl,
  storeReleaseDate,
} from "./price-parser";
import { HttpError } from "@/lib/api-errors";
import { parseRelease } from "@/lib/releases";
import { parseCoverImageUrl, type Cover } from "@/lib/covers";
import {
  storePreviewSchema,
  type StorePreview,
} from "./store-preview-contract";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function text(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}
function releaseFields(
  value: unknown,
): Pick<StorePreview["fields"], "release" | "year"> {
  const written = parseRelease(text(value));
  const release =
    written.kind === "unknown"
      ? parseRelease(storeReleaseDate(value) ?? "")
      : written;
  return "year" in release ? { release: release.value, year: release.year } : {};
}

async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  const host = new URL(url).hostname;
  for (let redirects = 0; redirects < 4; redirects++) {
    const target = new URL(url);
    if (
      target.protocol !== "https:" ||
      target.hostname !== host ||
      target.port ||
      target.username ||
      target.password
    )
      throw Error("Redirección de tienda rechazada");
    const response = await fetch(url, {
      redirect: "manual",
      cache: "no-store",
      signal,
      headers: { "User-Agent": "GameJournal/1.0" },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) throw Error("Redirección inválida");
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw Error("Tienda no disponible");
    }
    // Bound decompressed data too; Content-Length can be absent or compressed.
    const reader = response.body?.getReader();
    if (!reader) throw Error("Respuesta vacía");
    const decoder = new TextDecoder();
    let size = 0,
      body = "";
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > 8_000_000) throw Error("Página demasiado grande");
        body += decoder.decode(next.value, { stream: true });
      }
      return body + decoder.decode();
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  }
  throw Error("Demasiadas redirecciones");
}
function nintendoMetadata(html: string, url: string, requireIdentity = false) {
  const $ = load(html),
    target = parseStoreUrl(url);
  const nodes: Record<string, unknown>[] = [];
  function collect(value: unknown) {
    if (Array.isArray(value)) {
      value.forEach(collect);
      return;
    }
    const node = object(value);
    if (Object.keys(node).length) nodes.push(node);
    if (node["@graph"]) collect(node["@graph"]);
  }
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      collect(JSON.parse($(element).text()));
    } catch {}
  });
  const products = nodes.filter((node) =>
    [node["@type"]]
      .flat()
      .some((type) =>
        ["VideoGame", "Product", "SoftwareApplication"].includes(String(type)),
      ),
  );
  const selected = products.find((node) => {
    const offer = object(
      Array.isArray(node.offers) ? node.offers[0] : node.offers,
    );
    const candidate = node.url ?? offer.url;
    if (!candidate) return !requireIdentity && products.length === 1;
    try {
      const identity = parseStoreUrl(new URL(String(candidate), url).href);
      return (
        identity.store === target.store &&
        identity.product === target.product &&
        identity.region === target.region
      );
    } catch {
      return false;
    }
  });
  if (!selected) throw Error("No se encontró el producto solicitado");
  const platforms = [selected.gamePlatform]
    .flat()
    .map((value) => text(value))
    .map((value) =>
      /^(?:Nintendo )?Switch 2$/i.test(value)
        ? "Switch 2"
        : /^(?:Nintendo )?Switch$/i.test(value)
          ? "Switch"
          : "",
    )
    .filter(Boolean);
  let release: unknown = selected.datePublished ?? selected.releaseDate;
  if (!release) {
    $("h2,h3,dt").each((_, element) => {
      if (
        /^(release date|fecha de lanzamiento|fecha de estreno|fecha de salida)$/i.test(
          $(element).text().trim(),
        )
      )
        release = $(element).next().text().trim();
    });
  }
  return {
    title: text(selected.name),
    ...(platforms.length
      ? { platforms: [...new Set(platforms)].join("; ") }
      : {}),
    ...releaseFields(release),
    ...(nintendoProductImage(selected.image)
      ? {
          cover: {
            providerUrl: nintendoProductImage(selected.image)!,
            provider: "nintendo" as const,
          },
        }
      : {}),
  };
}
function nintendoProductImage(value: unknown): string | undefined {
  const candidate = Array.isArray(value) ? value[0] : value;
  const source =
    typeof candidate === "string" ? candidate : object(candidate).url;
  return parseCoverImageUrl(source);
}
export async function loadStorePreview(
  rawUrl: string,
  requestSignal?: AbortSignal,
  options: { includeUsPage?: boolean } = {},
): Promise<StorePreview> {
  let target: ReturnType<typeof parseStoreUrl>;
  try {
    target = parseStoreUrl(rawUrl.trim());
  } catch {
    throw new HttpError(
      "VALIDATION",
      "Usá una página de un juego de Steam o Nintendo compatible.",
      400,
    );
  }
  const signal = requestSignal
    ? AbortSignal.any([requestSignal, AbortSignal.timeout(12000)])
    : AbortSignal.timeout(12000);
  try {
    const additionalPagePromise =
      options.includeUsPage &&
      target.store === "nintendo" &&
      target.region === "AR"
        ? verifyUsCounterpart(target.product, signal)
        : Promise.resolve(undefined);
    let fields: StorePreview["fields"], quote: StorePreview["quote"];
    let cover: Cover | undefined;
    if (target.store === "steam") {
      const body = await fetchText(
        "https://store.steampowered.com/api/appdetails?appids=" +
          target.product +
          "&cc=" +
          target.region.toLowerCase() +
          "&l=english",
        signal,
      );
      const result = object(JSON.parse(body))[target.product];
      quote = parseSteam(result);
      const data = object(object(result).data),
        platforms = object(data.platforms);
      const image =
        parseCoverImageUrl(data.header_image) ??
        parseCoverImageUrl(data.capsule_image) ??
        parseCoverImageUrl(data.capsule_imagev5);
      if (image) cover = { providerUrl: image, provider: "steam" };
      fields = {
        title: quote.name ?? "",
        ...(Object.values(platforms).some((value) => value === true)
          ? { platforms: "PC" }
          : {}),
        ...releaseFields(quote.release),
      };
    } else {
      const html = await fetchText(target.url, signal);
      const metadata = nintendoMetadata(html, target.url);
      fields = metadata;
      cover = metadata.cover;
      delete (fields as typeof metadata & { cover?: Cover }).cover;
      try {
        quote = parseNintendo(html, target.url);
      } catch {
        quote = {
          status: "unavailable",
          price: null,
          regular: null,
          currency: null,
          discount: 0,
        };
      }
    }
    const additionalPage = await additionalPagePromise;
    return storePreviewSchema.parse({
      url: target.url,
      ...(additionalPage ? { additionalPages: [additionalPage] } : {}),
      ...(cover ? { cover } : {}),
      store: target.store,
      region: target.region,
      fields,
      quote,
      checkedAt: new Date().toISOString(),
    });
  } catch {
    throw new HttpError(
      "TEMPORARY",
      "No se pudieron traer los datos de la tienda. Reintentá o completá el juego manualmente.",
      503,
    );
  }
}

async function verifyUsCounterpart(
  product: string,
  requestSignal: AbortSignal,
): Promise<string | undefined> {
  const url = `https://www.nintendo.com/us/store/products/${product}/`;
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(3000)]);
  try {
    const html = await fetchText(url, signal);
    const fields = nintendoMetadata(html, url, true);
    return fields.title ? url : undefined;
  } catch {
    return undefined;
  }
}
