import type { Offer } from "@/lib/types";

export const formatPrice = (price: number, currency: string | null) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: currency ?? "USD",
  }).format(price);

export const formatOfferPrice = (offer: Offer) =>
  offer.price === null
    ? "Sin precio"
    : formatPrice(offer.price, offer.currency) + " " + (offer.currency ?? "");
