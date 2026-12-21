import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  isSingleUnitProduct,
  maxProductQuantity,
  productStockLabel,
  type Product,
} from "../services/productService";
import Icon from "./Icon";
import ProductCardImages from "./ProductCardImages";
import PremiumCartActions from "./PremiumCartActions";
import WishlistButton from "./WishlistButton";
import { useHomepageExposure } from "./useHomepageExposure";
import type { HomepagePlacement } from "../services/homepageMetrics";

interface ProductCardProps {
  product: Product;
  onAddToCart: (product: Product) => void | boolean | Promise<void | boolean>;
  quantity: number;
  onUpdateQuantity: (productId: number, change: number) => void | boolean | Promise<void | boolean>;
  section?: "catalog" | "recommended" | "home-related" | "related" | "wishlist" | "general";
  onSelect?: () => void;
  recommendationLabel?: string;
  compact?: boolean;
  onDismiss?: () => void;
  recommendationReason?: string;
  homepagePlacement?: HomepagePlacement;
  homepageSlot?: number;
}

export default function ProductCard({
  product,
  onAddToCart,
  quantity,
  onUpdateQuantity,
  section = "catalog",
  onSelect,
  recommendationLabel,
  compact,
  onDismiss,
  recommendationReason,
  homepagePlacement,
  homepageSlot,
}: ProductCardProps) {
  const location = useLocation();
  const detailsLink = useRef<HTMLAnchorElement>(null);
  const id = section === "catalog" ? `product-${product.id}` : `${section}-${product.id}`;
  const Heading =
    section === "catalog" || section === "wishlist"
      ? "h2"
      : section === "home-related"
        ? "h4"
        : "h3";
  const max = maxProductQuantity(product);
  const stockLabel = productStockLabel(product.availableQuantity);
  const returnTo = `${location.pathname}${location.search}#${id}`;
  const previousReturnTo = (location.state as { returnTo?: string } | null)?.returnTo;
  const { card, record, capture } = useHomepageExposure(
    product.id,
    homepagePlacement,
    homepageSlot,
  );

  function openProduct() {
    record("CLICK");
    onSelect?.();
  }

  useEffect(() => {
    if (location.hash !== `#${id}` || !detailsLink.current) return;
    detailsLink.current.closest("article")?.scrollIntoView({ block: "center" });
    detailsLink.current.focus({ preventScroll: true });
  }, [id, location.hash]);

  return (
    <article
      id={id}
      ref={card}
      data-homepage-placement={homepagePlacement}
      data-homepage-slot={homepagePlacement ? homepageSlot : undefined}
      data-product-id={homepagePlacement ? product.id : undefined}
      className={`relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#deded5] bg-white hover:border-[#b9c6bc] ${compact ? "shadow-sm transition-colors" : ""}`}
    >
      <div className="relative z-10">
        <ProductCardImages
          product={product}
          returnTo={returnTo}
          previousReturnTo={previousReturnTo}
          onSelect={openProduct}
          compact={compact}
        />
        {recommendationLabel && (
          <span className="pointer-events-none absolute left-1.5 top-2 rounded-full bg-[#173f34] px-2 py-1 text-[0.65rem] font-semibold text-white sm:left-2 sm:text-xs">
            {recommendationLabel}
          </span>
        )}
        <div className="absolute right-2 top-2">
          <WishlistButton product={product} onSaveStart={() => capture("SAVE")} />
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label={`Not interested in ${product.name}`}
            title="Not interested"
            onClick={onDismiss}
            className="absolute bottom-1.5 right-1.5 grid size-11 place-items-center rounded-full border border-[#dce5da] bg-white/95 text-[#4f6458] shadow-sm hover:bg-[#edf3ed]"
          >
            <Icon name="close" className="size-4" />
          </button>
        )}
      </div>
      <div className="flex flex-1 flex-col px-2.5 pb-3 pt-2.5 sm:px-3">
        <p className="text-xs text-slate-600">
          {product.category}
          {product.color && ` · ${product.color}`}
        </p>
        <Heading className="mt-1 break-words text-sm font-semibold text-slate-950 sm:text-base">
          <Link
            ref={detailsLink}
            to={`/products/${product.id}`}
            state={{ returnTo, previousReturnTo }}
            onClick={openProduct}
            className="hover:underline after:absolute after:inset-0 after:content-[''] focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue-700"
          >
            {product.name}
          </Link>
        </Heading>
        {recommendationReason && (
          <p className="mt-1.5 break-words text-xs leading-relaxed text-[#52675c]">
            {recommendationReason}
          </p>
        )}
        {product.rating != null && (
          <p className="mt-1 text-xs text-amber-800">
            ★ {product.rating} / 5{product.specifications?.["Rating basis"] && " · Editorial"}
          </p>
        )}
        <div className="my-2 flex flex-wrap items-baseline gap-x-2">
          <span className="font-semibold text-slate-950">
            ₹{product.price.toLocaleString("en-IN")}
          </span>
          {product.originalPrice != null && product.originalPrice > product.price && (
            <span className="text-xs text-slate-500 line-through">
              ₹{product.originalPrice.toLocaleString("en-IN")}
            </span>
          )}
        </div>
        {stockLabel && <p className="mb-2 text-xs font-semibold text-amber-900">{stockLabel}</p>}
        {isSingleUnitProduct(product) && (
          <p className="mb-2 text-xs text-slate-600">Limit one per order</p>
        )}
        <div className="relative z-10 mt-auto">
          {quantity === 0 ? (
            <button
              type="button"
              onClick={async () => {
                const added = capture("CART");
                if (await onAddToCart(product)) added();
              }}
              aria-label={`Add to cart: ${product.name}`}
              disabled={max === 0}
              className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#17463a] px-2 text-sm font-semibold text-white hover:bg-[#113a30] disabled:opacity-40"
            >
              <Icon name="cart" className="size-5 sm:hidden" />
              <span className="hidden sm:inline">Add to cart</span>
            </button>
          ) : max === 1 ? (
            <PremiumCartActions product={product} />
          ) : (
            <div className="flex items-center justify-between rounded-lg border border-slate-300">
              <button
                type="button"
                onClick={() => onUpdateQuantity(product.id, -1)}
                aria-label={`Decrease ${product.name} quantity`}
                className="grid min-h-11 min-w-9 place-items-center hover:bg-slate-100"
              >
                <Icon name="minus" />
              </button>
              <span className="text-sm font-semibold">{quantity}</span>
              <button
                type="button"
                onClick={async () => {
                  const added = capture("CART");
                  if (await onUpdateQuantity(product.id, 1)) added();
                }}
                disabled={quantity >= max}
                aria-label={`Increase ${product.name} quantity`}
                className="grid min-h-11 min-w-9 place-items-center hover:bg-slate-100 disabled:opacity-40"
              >
                <Icon name="plus" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
