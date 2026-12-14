import type { Offer } from "@/lib/types";
import { formatOfferPrice, formatPrice } from "@/features/stores/format-offer-price";
import { LoaderCircle } from "lucide-react";

/** Says nothing for a full price that never changed: it is always the lowest. */
function LowestPrice({ offer: { price, currency, discount, lowest } }: { offer: Offer }) {
  if (!lowest || price === null || lowest.currency !== currency) return null;
  if (lowest.price < price)
    return (
      <small className="wishlist-lowest muted">
        Mínimo registrado: {formatPrice(lowest.price, currency)}
      </small>
    );
  return discount > 0 ? (
    <small className="wishlist-lowest at-lowest">★ Igual al mínimo registrado</small>
  ) : null;
}

export function WishlistPrice({
  offers,
  refreshing = false,
}: {
  offers: Offer[];
  refreshing?: boolean;
}) {
  if (refreshing)
    return (
      <span
        className="wishlist-prices"
        aria-busy="true"
        role="status"
        aria-label="Actualizando precios"
      >
        <LoaderCircle size={14} className="save-spinner" aria-hidden="true" />
      </span>
    );
  if (!offers.length)
    return (
      <span className="wishlist-prices" aria-busy="false">
        <span className="muted">Sin precio</span>
      </span>
    );
  return (
    <span className="wishlist-prices" aria-busy="false">
      {offers.map((offer) => (
        <span className="wishlist-quote" key={offer.id}>
          <span className="wishlist-price-line">
            {offer.discount > 0 && offer.price !== null && (
              <span className="discount">−{offer.discount}%</span>
            )}
            <span className="wishlist-price">
              {formatOfferPrice(offer)}
            </span>
          </span>
          <LowestPrice offer={offer} />
          {offers.length > 1 && (
            <small className="muted">
              {offer.store === "steam" ? "Steam" : "Nintendo"} · {offer.region}
            </small>
          )}
          {offer.error && (
            <small className="muted">
              {offer.price === null
                ? "Consulta no disponible"
                : "Último precio conservado"}
            </small>
          )}
        </span>
      ))}
    </span>
  );
}
